// URL de login que conserva la sección pedida. El destino siempre pasa por
// safeNextPath (S1): cualquier cosa fuera de la app vuelve a /espacio.
import { safeNextPath } from "./redirect";

export function loginPathWithNext(requested: string | null | undefined): string {
  return `/login?next=${encodeURIComponent(safeNextPath(requested))}`;
}

/** Rutas privadas que exigen sesión (el proxy redirige si no la hay). */
export function requiresSession(pathname: string): boolean {
  return pathname === "/espacio" || pathname.startsWith("/espacio/");
}
