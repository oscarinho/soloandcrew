import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInvite } from "@/app/espacio/ajustes/equipo/actions";
import { acceptInvitation, startInvitationLogin } from "@/app/invitacion/actions";
import { signInWithGoogle } from "@/app/login/actions";

const { cookieJar, getUser, rpc, signInWithOAuth } = vi.hoisted(() => ({
  cookieJar: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
  getUser: vi.fn(),
  rpc: vi.fn(),
  signInWithOAuth: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => cookieJar,
  headers: async () => new Headers({ host: "localhost:3000" }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(path); },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser, signInWithOAuth }, rpc }),
}));

const token = `inv_${"a1".repeat(32)}`;

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { email: "ana@ejemplo.com" } } });
});
afterEach(() => vi.unstubAllEnvs());

describe("N5b creación de enlaces", () => {
  function inviteForm() {
    const form = new FormData();
    form.set("email", "ana@ejemplo.com");
    form.set("role", "viewer");
    form.set("workspace_id", "0f0e0d0c-0b0a-4000-8000-000000000001");
    return form;
  }

  it("rechaza un SITE_URL inválido antes del RPC", async () => {
    vi.stubEnv("SITE_URL", "https://evil.com");
    await expect(createInvite({}, inviteForm())).resolves.toEqual({
      error: "Falta configurar SITE_URL con un origen permitido.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("forma el enlace con el origen configurado y ajeno a la cabecera", async () => {
    vi.stubEnv("SITE_URL", "https://soloandcrew.vercel.app/");
    rpc.mockResolvedValue({ data: token });
    await expect(createInvite({}, inviteForm())).resolves.toEqual({
      link: `https://soloandcrew.vercel.app/invitacion/${token}`,
      email: "ana@ejemplo.com",
    });
    expect(rpc).toHaveBeenCalledWith("create_invitation", expect.any(Object));
  });
});

describe("N5b continuación de la invitación", () => {
  it("guarda la invitación en una cookie temporal y envía a OAuth solo el destino fijo", async () => {
    vi.stubEnv("SITE_URL", "http://localhost:3000");
    const loginUrl = await startInvitationLogin(token).catch((error: Error) => error.message);
    expect(loginUrl).toBe("/login?next=/invitacion");
    expect(cookieJar.set).toHaveBeenCalledWith("sc_invite_token", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
      secure: false,
    });

    const loginForm = new FormData();
    loginForm.set("next", new URL(loginUrl, "http://localhost:3000").searchParams.get("next") ?? "");
    signInWithOAuth.mockResolvedValue({ data: { url: "https://oauth.example.test" } });
    await expect(signInWithGoogle(loginForm)).rejects.toThrow("https://oauth.example.test");
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: "http://localhost:3000/auth/callback?next=%2Finvitacion" },
    });
  });

  it("rechaza un token inválido sin escribir la cookie", async () => {
    await expect(startInvitationLogin("inv_123")).rejects.toThrow("/invitacion?error=invitation_invalid");
    expect(cookieJar.set).not.toHaveBeenCalled();
  });

  it("reinicia el login sin token en la URL si caducó la sesión", async () => {
    vi.stubEnv("SITE_URL", "https://soloandcrew.vercel.app");
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(acceptInvitation(token)).rejects.toThrow("/login?next=/invitacion");
    expect(cookieJar.set).toHaveBeenCalledWith("sc_invite_token", token, expect.objectContaining({ secure: true }));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("conserva el error del RPC sin añadir el token a la URL", async () => {
    cookieJar.get.mockReturnValue({ value: token });
    rpc.mockResolvedValue({ error: { message: "invitation_email_mismatch" } });
    await expect(acceptInvitation(null)).rejects.toThrow("/invitacion?error=invitation_email_mismatch");
    expect(cookieJar.delete).not.toHaveBeenCalled();
  });

  it("borra la cookie tras aceptar y entra al espacio", async () => {
    cookieJar.get.mockReturnValue({ value: token });
    rpc.mockResolvedValue({ error: null });
    await expect(acceptInvitation(null)).rejects.toThrow("/espacio");
    expect(rpc).toHaveBeenCalledWith("accept_invitation", { p_token: token });
    expect(cookieJar.delete).toHaveBeenCalledWith({ name: "sc_invite_token", path: "/" });
  });
});
