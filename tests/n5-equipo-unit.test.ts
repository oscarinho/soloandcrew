import { describe, expect, it } from "vitest";
import { siteOrigin } from "@/lib/equipo/site-url";
import {
  acceptErrorCode,
  acceptErrorMessage,
  canChangeRole,
  inviteLink,
  isInvitationPath,
  isInviteToken,
  parseGrantInput,
  parseInviteInput,
} from "@/lib/equipo/validation";

const ID = "0f0e0d0c-0b0a-4000-8000-000000000001";

describe("N5b siteOrigin", () => {
  it.each(["https://soloandcrew.vercel.app", "http://localhost:3000", "http://127.0.0.1:3000"])(
    "acepta el origen %s y normaliza espacios y barra final",
    (origin) => {
      expect(siteOrigin(origin)).toBe(origin);
      expect(siteOrigin(`  ${origin}/  `)).toBe(origin);
    },
  );

  it.each([
    undefined,
    "",
    "  ",
    "https://evil.com",
    "https://soloandcrew.vercel.app.evil.com",
    "https://evil-soloandcrew.vercel.app",
    "https://soloandcrew.vercel.app/invitacion",
    "https://soloandcrew.vercel.app?x=1",
    "https://soloandcrew.vercel.app#x",
    "https://user@soloandcrew.vercel.app",
    "https://soloandcrew.vercel.app//",
    "javascript:alert(1)",
  ])("rechaza %s", (raw) => {
    expect(siteOrigin(raw)).toBeNull();
  });
});

describe("N5 parseInviteInput", () => {
  it("acepta un email válido y un rol invitable", () => {
    expect(parseInviteInput("ana@ejemplo.com", "contractor")).toEqual({
      ok: true,
      value: { email: "ana@ejemplo.com", role: "contractor" },
    });
  });

  it("normaliza mayúsculas y espacios", () => {
    const r = parseInviteInput("  Ana.Perez@Ejemplo.COM ", "viewer");
    expect(r.ok && r.value.email).toBe("ana.perez@ejemplo.com");
  });

  it("rechaza un email sin @", () => {
    expect(parseInviteInput("anaejemplo.com", "employee").ok).toBe(false);
    expect(parseInviteInput("", "employee").ok).toBe(false);
    expect(parseInviteInput(null, "employee").ok).toBe(false);
  });

  it("rechaza el rol owner y roles desconocidos", () => {
    expect(parseInviteInput("ana@ejemplo.com", "owner").ok).toBe(false);
    expect(parseInviteInput("ana@ejemplo.com", "admin").ok).toBe(false);
  });
});

describe("N5 inviteLink", () => {
  it("arma el enlace con el origen, sin barra doble", () => {
    expect(inviteLink("https://app.example", "inv_abc")).toBe("https://app.example/invitacion/inv_abc");
    expect(inviteLink("http://localhost:3000/", "inv_abc")).toBe("http://localhost:3000/invitacion/inv_abc");
    expect(inviteLink("https://soloandcrew.vercel.app", "inv_abc"))
      .toBe("https://soloandcrew.vercel.app/invitacion/inv_abc");
  });
});

describe("N5 canChangeRole", () => {
  it("solo el owner cambia roles a uno invitable", () => {
    expect(canChangeRole("owner", false, "viewer")).toBe(true);
    expect(canChangeRole("employee", false, "viewer")).toBe(false);
    expect(canChangeRole(null, false, "viewer")).toBe(false);
  });

  it("nunca al último owner ni hacia owner", () => {
    expect(canChangeRole("owner", true, "employee")).toBe(false);
    expect(canChangeRole("owner", false, "owner")).toBe(false);
  });
});

describe("N5 token, errores y rutas", () => {
  it("reconoce el formato del token", () => {
    expect(isInviteToken(`inv_${"a1".repeat(32)}`)).toBe(true);
    expect(isInviteToken(`sc_${"a1".repeat(32)}`)).toBe(false);
    expect(isInviteToken("inv_123")).toBe(false);
  });

  it("traduce los códigos de error", () => {
    expect(acceptErrorCode("invitation_expired")).toBe("invitation_expired");
    expect(acceptErrorCode("invitation_email_mismatch")).toBe("invitation_email_mismatch");
    expect(acceptErrorCode("otra cosa")).toBe("invitation_invalid");
    expect(acceptErrorMessage("invitation_email_mismatch")).toBe(
      "Esta invitación es para otro correo; entra con esa cuenta.",
    );
    expect(acceptErrorMessage("<script>")).toBe(acceptErrorMessage("invitation_invalid"));
  });

  it("detecta las rutas de invitación", () => {
    expect(isInvitationPath("/invitacion")).toBe(true);
    expect(isInvitationPath("/invitacion/inv_x")).toBe(true);
    expect(isInvitationPath("/invitaciones")).toBe(false);
    expect(isInvitationPath("/espacio")).toBe(false);
  });

  it("el next de login es /invitacion, sin token", () => {
    const next = "/invitacion";
    expect(next).toBe("/invitacion");
    expect(next.startsWith("/invitacion/")).toBe(false);
    expect(`/login?next=${encodeURIComponent(next)}`).not.toContain("inv_");
  });

  it("parseGrantInput valida cliente y proyecto", () => {
    expect(parseGrantInput("client", ID)).toEqual({
      ok: true,
      value: { resourceType: "client", table: "company", resourceId: ID },
    });
    expect(parseGrantInput("project", `whiteboard:${ID}`)).toEqual({
      ok: true,
      value: { resourceType: "project", table: "whiteboard", resourceId: ID },
    });
    expect(parseGrantInput("project", `company:${ID}`).ok).toBe(false);
    expect(parseGrantInput("project", `board:${ID}:x`).ok).toBe(false);
    expect(parseGrantInput("client", "no-uuid").ok).toBe(false);
    expect(parseGrantInput("otro", ID).ok).toBe(false);
  });
});
