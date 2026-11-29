// Brand kit (B1b). Funciones puras: las usan las Server Actions y la subida de
// logos de app/espacio/marca, y las pruebas. Mismo formato que valida B1a en la base:
// colors = [{name, hex #RRGGBB}], fonts = {heading, body}, rutas
// <workspace_id>/logos/<uuid>.<ext> en el bucket brand-assets.
import { parseUuid, type Validation } from "@/lib/profile";

export const BRAND_BUCKET = "brand-assets";
export const COLOR_NAME_MAX = 40;
export const COLORS_MAX = 12;
export const VOICE_MAX = 2000;
export const LIST_ITEM_MAX = 200;
export const LIST_MAX = 20;
export const LOGOS_MAX = 10;
export const LOGO_MAX_BYTES = 5 * 1024 * 1024; // igual que el bucket
export const SIGNED_URL_SECONDS = 60 * 60;

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export type BrandColor = { name: string; hex: string };
export type BrandFonts = { heading: string; body: string };
export type BrandDraft = {
  colors: BrandColor[];
  fonts: BrandFonts;
  voice: string | null;
  voice_examples: string[];
  avoid: string[];
  logo_paths: string[];
};

// Lista corta de tipografías del sistema. No se cargan fuentes externas: cada una
// lleva su respaldo del sistema en `stack`.
export const BRAND_FONTS = [
  { name: "Sistema", stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { name: "Inter", stack: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { name: "Arial", stack: "Arial, Helvetica, sans-serif" },
  { name: "Helvetica", stack: "Helvetica, Arial, sans-serif" },
  { name: "Verdana", stack: "Verdana, Geneva, sans-serif" },
  { name: "Trebuchet MS", stack: "'Trebuchet MS', Helvetica, sans-serif" },
  { name: "Georgia", stack: "Georgia, 'Times New Roman', serif" },
  { name: "Times New Roman", stack: "'Times New Roman', Times, serif" },
  { name: "Courier New", stack: "'Courier New', Courier, monospace" },
] as const;

const FALLBACK_STACK = BRAND_FONTS[0].stack;

export function isHexColor(raw: unknown): raw is string {
  return typeof raw === "string" && HEX_RE.test(raw);
}

export function isBrandFont(raw: unknown): raw is string {
  return typeof raw === "string" && BRAND_FONTS.some((f) => f.name === raw);
}

// font-family para mostrar: la de la lista o, si no está, el nombre entre
// comillas seguido del respaldo del sistema.
export function fontStack(name: string | null | undefined): string {
  if (!name) return FALLBACK_STACK;
  const known = BRAND_FONTS.find((f) => f.name === name);
  if (known) return known.stack;
  const safe = name.replace(/["'\\;{}<>]/g, "").trim();
  return safe ? `"${safe}", ${FALLBACK_STACK}` : FALLBACK_STACK;
}

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

// Filas del editor: nombre y hex por posición; las marcadas en `remove` (índices)
// o sin nombre se descartan (así la fila vacía de «añadir» no cuenta).
export function validateColors(
  names: unknown[],
  hexes: unknown[],
  remove: unknown[] = [],
): Validation<BrandColor[]> {
  const removed = new Set(remove.map((r) => String(r)));
  const colors: BrandColor[] = [];
  for (let i = 0; i < names.length; i++) {
    if (removed.has(String(i))) continue;
    const name = text(names[i]);
    if (!name) continue;
    if (name.length > COLOR_NAME_MAX)
      return { ok: false, error: `El nombre del color admite hasta ${COLOR_NAME_MAX} caracteres.` };
    const hex = text(hexes[i]);
    if (!isHexColor(hex)) return { ok: false, error: `El color «${name}» no es un hex válido (#RRGGBB).` };
    colors.push({ name, hex: hex.toUpperCase() });
  }
  if (colors.length > COLORS_MAX) return { ok: false, error: `Hasta ${COLORS_MAX} colores.` };
  return { ok: true, value: colors };
}

export function validateFonts(heading: unknown, body: unknown): Validation<BrandFonts> {
  const h = text(heading);
  const b = text(body);
  if (h && !isBrandFont(h)) return { ok: false, error: "Tipografía de titulares no válida." };
  if (b && !isBrandFont(b)) return { ok: false, error: "Tipografía de texto no válida." };
  return { ok: true, value: { heading: h, body: b } };
}

// Una entrada por línea; se ignoran las vacías.
export function parseLines(raw: unknown, label: string): Validation<string[]> {
  const items = text(raw)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (items.length > LIST_MAX) return { ok: false, error: `${label}: hasta ${LIST_MAX} líneas.` };
  if (items.some((l) => l.length > LIST_ITEM_MAX))
    return { ok: false, error: `${label}: cada línea admite hasta ${LIST_ITEM_MAX} caracteres.` };
  return { ok: true, value: items };
}

export type DraftFields = Omit<BrandDraft, "logo_paths">;

// Campos del formulario del borrador (sin logos: se gestionan aparte).
export function validateDraftForm(form: {
  colorNames: unknown[];
  colorHexes: unknown[];
  colorRemove?: unknown[];
  heading: unknown;
  body: unknown;
  voice: unknown;
  voiceExamples: unknown;
  avoid: unknown;
}): Validation<DraftFields> {
  const colors = validateColors(form.colorNames, form.colorHexes, form.colorRemove);
  if (!colors.ok) return colors;
  const fonts = validateFonts(form.heading, form.body);
  if (!fonts.ok) return fonts;
  const voice = text(form.voice);
  if (voice.length > VOICE_MAX) return { ok: false, error: `La voz admite hasta ${VOICE_MAX} caracteres.` };
  const examples = parseLines(form.voiceExamples, "Ejemplos");
  if (!examples.ok) return examples;
  const avoid = parseLines(form.avoid, "Cosas a evitar");
  if (!avoid.ok) return avoid;
  return {
    ok: true,
    value: {
      colors: colors.value,
      fonts: fonts.value,
      voice: voice || null,
      voice_examples: examples.value,
      avoid: avoid.value,
    },
  };
}

// Lectura defensiva de las columnas jsonb (la base ya valida el formato).
export function parseColors(raw: unknown): BrandColor[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c) =>
    c && typeof c === "object" && typeof c.name === "string" && isHexColor(c.hex)
      ? [{ name: c.name as string, hex: c.hex as string }]
      : [],
  );
}

export function parseFonts(raw: unknown): BrandFonts {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    heading: typeof o.heading === "string" ? o.heading : "",
    body: typeof o.body === "string" ? o.body : "",
  };
}

export type ApprovedSource = {
  colors: unknown;
  fonts: unknown;
  voice: string | null;
  voice_examples: string[] | null;
  avoid: string[] | null;
  logo_paths: string[] | null;
};

// Borrador inicial: copia de la versión aprobada (o vacío si no hay ninguna).
// Las tipografías fuera de la lista corta se vacían para que el editor las acepte;
// los logos solo se copian si están bajo la carpeta del workspace.
export function draftFromApproved(workspaceId: string, approved: ApprovedSource | null): BrandDraft {
  if (!approved) {
    return { colors: [], fonts: { heading: "", body: "" }, voice: null, voice_examples: [], avoid: [], logo_paths: [] };
  }
  const fonts = parseFonts(approved.fonts);
  return {
    colors: parseColors(approved.colors),
    fonts: {
      heading: isBrandFont(fonts.heading) ? fonts.heading : "",
      body: isBrandFont(fonts.body) ? fonts.body : "",
    },
    voice: approved.voice?.trim() || null,
    voice_examples: [...(approved.voice_examples ?? [])],
    avoid: [...(approved.avoid ?? [])],
    logo_paths: (approved.logo_paths ?? []).filter((p) => isWorkspaceLogoPath(workspaceId, p)),
  };
}

// ---------------------------------------------------------------------------
// Logos
// ---------------------------------------------------------------------------

const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};
const LOGO_EXTS = ["png", "jpg", "jpeg", "webp", "svg"];

export const LOGO_ACCEPT = Object.keys(LOGO_TYPES).join(",");

// Valida tipo, extensión y tamaño antes de subir. Devuelve la extensión a usar.
export function validateLogoFile(file: { name: string; type: string; size: number }): Validation<string> {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : "";
  const typeExt = LOGO_TYPES[file.type];
  if (!typeExt || !LOGO_EXTS.includes(ext)) return { ok: false, error: "El logo debe ser PNG, JPG, WebP o SVG." };
  // La extensión debe corresponder al tipo (jpeg y jpg son lo mismo).
  if ((ext === "jpeg" ? "jpg" : ext) !== typeExt)
    return { ok: false, error: "La extensión no coincide con el tipo del archivo." };
  if (file.size <= 0) return { ok: false, error: "El archivo está vacío." };
  if (file.size > LOGO_MAX_BYTES) return { ok: false, error: "El logo admite hasta 5 MB." };
  return { ok: true, value: typeExt };
}

const LOGO_PATH_RE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/logos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpe?g|webp|svg)$/;

// Ruta del objeto: siempre <workspace_id>/logos/<uuid>.<ext>.
export function logoPath(workspaceId: string, fileId: string, ext: string): string {
  const ws = parseUuid(workspaceId);
  const id = parseUuid(fileId);
  const e = ext.toLowerCase();
  if (!ws || !id || !LOGO_EXTS.includes(e)) throw new Error("Ruta de logo inválida");
  return `${ws}/logos/${id}.${e}`;
}

export function isWorkspaceLogoPath(workspaceId: string, path: unknown): path is string {
  if (typeof path !== "string") return false;
  const m = LOGO_PATH_RE.exec(path);
  return Boolean(m && m[1] === parseUuid(workspaceId));
}
