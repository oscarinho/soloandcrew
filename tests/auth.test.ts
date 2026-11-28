import { describe, expect, it, vi } from "vitest";
import { DEFAULT_AFTER_LOGIN, safeNextPath } from "@/lib/auth/redirect";
import { defaultWorkspaceName, ensureWorkspace } from "@/lib/auth/workspace";

describe("safeNextPath", () => {
  it("acepta rutas internas", () => {
    expect(safeNextPath("/aprobaciones")).toBe("/aprobaciones");
    expect(safeNextPath("/espacio?x=1")).toBe("/espacio?x=1");
  });

  it("rechaza destinos externos o vacíos", () => {
    for (const bad of [null, undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "evil", "/a\nb"]) {
      expect(safeNextPath(bad)).toBe(DEFAULT_AFTER_LOGIN);
    }
  });
});

describe("defaultWorkspaceName", () => {
  it("usa el nombre de Google, luego el correo", () => {
    expect(defaultWorkspaceName({ user_metadata: { full_name: "Ana Pérez" } })).toBe("Espacio de Ana Pérez");
    expect(defaultWorkspaceName({ email: "ana@x.com", user_metadata: {} })).toBe("Espacio de ana");
    expect(defaultWorkspaceName({})).toBe("Mi espacio");
  });
});

function fakeClient(opts: {
  rows?: { id: string }[];
  selectError?: unknown;
  rpcResult?: { data: string | null; error: unknown };
}) {
  const limit = vi.fn().mockResolvedValue({ data: opts.rows ?? [], error: opts.selectError ?? null });
  const select = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn().mockResolvedValue(opts.rpcResult ?? { data: "ws-new", error: null });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { client: { from, rpc } as any, from, rpc };
}

describe("ensureWorkspace", () => {
  const user = { email: "oscar@x.com", user_metadata: { full_name: "Óscar" } };

  it("no crea nada si ya tiene un workspace", async () => {
    const { client, rpc } = fakeClient({ rows: [{ id: "ws-1" }] });
    await expect(ensureWorkspace(client, user)).resolves.toEqual({ ok: true, workspaceId: "ws-1", created: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("en el primer login crea el workspace por RPC create_workspace", async () => {
    const { client, rpc, from } = fakeClient({ rows: [] });
    await expect(ensureWorkspace(client, user)).resolves.toEqual({ ok: true, workspaceId: "ws-new", created: true });
    expect(from).toHaveBeenCalledWith("workspace");
    expect(rpc).toHaveBeenCalledWith("create_workspace", { p_name: "Espacio de Óscar" });
  });

  it("no crea si falla la lectura", async () => {
    const { client, rpc } = fakeClient({ selectError: { message: "x" } });
    const res = await ensureWorkspace(client, user);
    expect(res.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("devuelve error si la RPC falla", async () => {
    const { client } = fakeClient({ rows: [], rpcResult: { data: null, error: { message: "42501" } } });
    expect((await ensureWorkspace(client, user)).ok).toBe(false);
  });
});
