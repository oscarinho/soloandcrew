// Destino tras el login. Solo rutas internas: evita redirecciones abiertas
// (`//evil.com`, `/\evil.com`, `/%2F%2Fevil.com`, `https://...`).
export const DEFAULT_AFTER_LOGIN = "/espacio";

const MAX_LENGTH = 2048;
// Origen ficticio: si la ruta resuelta sale de él, apuntaba fuera de la app.
const BASE = "https://soloandcrew.invalid";
// Controles C0/C1 y cualquier espacio en blanco Unicode (\t, \n,  , 　...).
const FORBIDDEN = /[\u0000-\u001f\u007f-\u009f\s]/u;

function looksExternal(path: string): boolean {
  return path.startsWith("//") || path.startsWith("/\\");
}

export function safeNextPath(next: string | null | undefined): string {
  if (!next || next.length > MAX_LENGTH || !next.startsWith("/")) return DEFAULT_AFTER_LOGIN;
  if (looksExternal(next) || next.includes("\\") || FORBIDDEN.test(next)) return DEFAULT_AFTER_LOGIN;

  let decoded: string;
  try {
    // La búsqueda puede contener %20 como dato. Déjalo codificado para validar.
    const toValidate = next.replace(/^([^?#]*\?)([^#]*)/u, (_, prefix: string, query: string) => {
      return prefix + query.replaceAll("%20", "%2520");
    });
    decoded = decodeURIComponent(toValidate);
  } catch {
    return DEFAULT_AFTER_LOGIN;
  }
  if (looksExternal(decoded) || decoded.includes("\\") || FORBIDDEN.test(decoded)) return DEFAULT_AFTER_LOGIN;

  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return DEFAULT_AFTER_LOGIN;
  }
  if (url.origin !== BASE || looksExternal(url.pathname)) return DEFAULT_AFTER_LOGIN;
  return `${url.pathname}${url.search}${url.hash}`;
}
