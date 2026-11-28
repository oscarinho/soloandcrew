// Destino tras el login. Solo rutas internas: evita redirecciones abiertas
// (`//evil.com`, `/\evil.com`, `https://...`).
export const DEFAULT_AFTER_LOGIN = "/espacio";

export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return DEFAULT_AFTER_LOGIN;
  if (next.startsWith("//") || next.startsWith("/\\")) return DEFAULT_AFTER_LOGIN;
  if (/[\u0000-\u001f]/.test(next)) return DEFAULT_AFTER_LOGIN;
  return next;
}
