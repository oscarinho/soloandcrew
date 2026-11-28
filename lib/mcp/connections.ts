// M1b — Validación pura de /espacio/ajustes/conexiones (sin red).
import type { Validation } from "@/lib/profile";

export const MCP_URL = "https://soloandcrew.vercel.app/api/mcp";
export const TOKEN_NAME_MAX = 80;
export const TOKEN_DAYS_MIN = 1;
export const TOKEN_DAYS_MAX = 365;
export const TOKEN_DAYS_DEFAULT = 90;

export function validateTokenName(raw: unknown): Validation<string> {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return { ok: false, error: "Escribe un nombre para el token." };
  if (name.length > TOKEN_NAME_MAX) return { ok: false, error: `El nombre admite hasta ${TOKEN_NAME_MAX} caracteres.` };
  return { ok: true, value: name };
}

export function validateTokenDays(raw: unknown): Validation<number> {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!/^\d+$/.test(text)) return { ok: false, error: "La vigencia debe ser un número de días." };
  const days = Number(text);
  if (days < TOKEN_DAYS_MIN || days > TOKEN_DAYS_MAX) {
    return { ok: false, error: `La vigencia va de ${TOKEN_DAYS_MIN} a ${TOKEN_DAYS_MAX} días.` };
  }
  return { ok: true, value: days };
}

export function claudeMcpAddCommand(token: string): string {
  return `claude mcp add --transport http soloandcrew ${MCP_URL} --header "Authorization: Bearer ${token}"`;
}

export type GrantState = "activo" | "vencido" | "revocado";

export function grantState(g: { revoked_at: string | null; expires_at: string | null }, now = new Date()): GrantState {
  if (g.revoked_at) return "revocado";
  if (g.expires_at && new Date(g.expires_at) <= now) return "vencido";
  return "activo";
}
