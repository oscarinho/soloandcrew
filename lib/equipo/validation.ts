// N5 — Equipo: validación pura (servidor). La base vuelve a validar todo en
// create_invitation / set_member_role; esto da mensajes claros antes.
import type { Database } from "@/lib/supabase/types";

export type MemberRole = Database["public"]["Enums"]["member_role"];
export type InvitableRole = Exclude<MemberRole, "owner">;

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Dueño",
  employee: "Empleado",
  contractor: "Freelancer o proveedor",
  viewer: "Lector",
};

export const INVITABLE_ROLES: readonly InvitableRole[] = ["employee", "contractor", "viewer"];

export const STATUS_LABELS: Record<Database["public"]["Enums"]["membership_status"], string> = {
  invited: "Invitado",
  active: "Activo",
  revoked: "Sin acceso",
};

export const EMAIL_MAX = 254;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isInvitableRole(raw: unknown): raw is InvitableRole {
  return typeof raw === "string" && (INVITABLE_ROLES as readonly string[]).includes(raw);
}

export type InviteInput = { email: string; role: InvitableRole };
export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseInviteInput(email: unknown, role: unknown): Parsed<InviteInput> {
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!normalized || normalized.length > EMAIL_MAX || !EMAIL_RE.test(normalized)) {
    return { ok: false, error: "Escribe un correo válido." };
  }
  if (!isInvitableRole(role)) {
    return { ok: false, error: "Elige un rol: Empleado, Freelancer o proveedor, o Lector." };
  }
  return { ok: true, value: { email: normalized, role } };
}

export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/invitacion/${token}`;
}

// Solo el owner cambia roles; nunca a owner (transferir propiedad queda fuera)
// y nunca al último owner activo.
export function canChangeRole(actorRole: MemberRole | null, targetIsLastOwner: boolean, newRole: unknown): boolean {
  return actorRole === "owner" && !targetIsLastOwner && isInvitableRole(newRole);
}

export const INVITE_TOKEN_RE = /^inv_[0-9a-f]{64}$/;

export function isInviteToken(raw: unknown): raw is string {
  return typeof raw === "string" && INVITE_TOKEN_RE.test(raw);
}

export type AcceptErrorCode = "invitation_invalid" | "invitation_expired" | "invitation_email_mismatch";

const ACCEPT_ERRORS: Record<AcceptErrorCode, string> = {
  invitation_invalid: "Este enlace no es válido o ya se usó.",
  invitation_expired: "Esta invitación venció. Pide al dueño un enlace nuevo.",
  invitation_email_mismatch: "Esta invitación es para otro correo; entra con esa cuenta.",
};

export function acceptErrorCode(message: string | null | undefined): AcceptErrorCode {
  if (message === "invitation_expired" || message === "invitation_email_mismatch") return message;
  return "invitation_invalid";
}

export function acceptErrorMessage(code: unknown): string {
  return typeof code === "string" && code in ACCEPT_ERRORS
    ? ACCEPT_ERRORS[code as AcceptErrorCode]
    : ACCEPT_ERRORS.invitation_invalid;
}

// Asignación de acceso (access_grant). Cliente = company; proyecto = board o
// whiteboard, elegido en un select con valor "board:<uuid>" o "whiteboard:<uuid>".
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type GrantInput =
  | { resourceType: "client"; table: "company"; resourceId: string }
  | { resourceType: "project"; table: "board" | "whiteboard"; resourceId: string };

export function parseGrantInput(kind: unknown, value: unknown): Parsed<GrantInput> {
  const invalid = { ok: false as const, error: "Elige un cliente o proyecto." };
  if (typeof value !== "string") return invalid;
  if (kind === "client") {
    return UUID_RE.test(value)
      ? { ok: true, value: { resourceType: "client", table: "company", resourceId: value.toLowerCase() } }
      : invalid;
  }
  if (kind === "project") {
    const [table, id, ...rest] = value.split(":");
    if (rest.length > 0 || (table !== "board" && table !== "whiteboard") || !id || !UUID_RE.test(id)) return invalid;
    return { ok: true, value: { resourceType: "project", table, resourceId: id.toLowerCase() } };
  }
  return invalid;
}

// Solo freelancers/proveedores y lectores necesitan asignaciones (G4).
export function needsAccessGrants(role: MemberRole): boolean {
  return role === "contractor" || role === "viewer";
}

// El callback de OAuth no crea espacio propio si el destino es una invitación.
export function isInvitationPath(path: string): boolean {
  return path === "/invitacion" || path.startsWith("/invitacion/");
}
