// Validación del perfil y del nombre del espacio (U1). Funciones puras: las usan
// las Server Actions de app/espacio/ajustes y las pruebas.
export const DEFAULT_TIMEZONE = "America/Guayaquil";
export const DISPLAY_NAME_MAX = 80;
export const WORKSPACE_NAME_MAX = 120;

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

function validateName(raw: unknown, max: number, label: string): Validation<string> {
  if (typeof raw !== "string") return { ok: false, error: `${label} es obligatorio.` };
  const value = raw.trim();
  if (!value) return { ok: false, error: `${label} es obligatorio.` };
  if (value.length > max) return { ok: false, error: `${label} admite hasta ${max} caracteres.` };
  return { ok: true, value };
}

export function validateDisplayName(raw: unknown): Validation<string> {
  return validateName(raw, DISPLAY_NAME_MAX, "El nombre");
}

export function validateWorkspaceName(raw: unknown): Validation<string> {
  return validateName(raw, WORKSPACE_NAME_MAX, "El nombre del espacio");
}

export function supportedTimezones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  // Algunos motores omiten UTC de la lista; lo añadimos para que siempre sea elegible.
  return zones.includes("UTC") ? zones : [...zones, "UTC"];
}

export function validateTimezone(raw: unknown): Validation<string> {
  if (typeof raw !== "string" || !raw.trim()) return { ok: false, error: "Elige una zona horaria." };
  const value = raw.trim();
  if (!supportedTimezones().includes(value)) return { ok: false, error: "Zona horaria no válida." };
  return { ok: true, value };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUuid(raw: unknown): string | null {
  return typeof raw === "string" && UUID_RE.test(raw) ? raw.toLowerCase() : null;
}

export type ProfileUser = {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

// Nombre inicial: full_name de Google o la parte local del correo.
export function defaultDisplayName(user: ProfileUser): string {
  const meta = user.user_metadata ?? {};
  const fullName = typeof meta.full_name === "string" ? meta.full_name.trim() : "";
  const emailUser = user.email?.split("@")[0]?.trim() ?? "";
  const base = (fullName || emailUser).slice(0, DISPLAY_NAME_MAX).trim();
  return base || "Sin nombre";
}
