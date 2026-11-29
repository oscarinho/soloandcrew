// Páginas (P1). Funciones puras: las usan las Server Actions de app/espacio/paginas
// y las pruebas. La base de datos vuelve a normalizar las etiquetas.
import { parseUuid, type Validation } from "@/lib/profile";

export const TITLE_MAX = 160;
export const BODY_MAX = 100000;
export const TAGS_MAX = 20;
export const TAG_MAX = 40;

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

// Caracteres como los cuenta Postgres (puntos de código).
function chars(value: string): number {
  return Array.from(value).length;
}

// Misma regla que private.page_normalize_tags: minúsculas, espacios internos
// colapsados, sin vacías ni repetidas, en el orden en que llegan.
export function normalizeTag(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().toLowerCase() : "";
}

export function normalizeTags(raw: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const t of raw) {
    const tag = normalizeTag(t);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

// Campo de formulario «ventas, Reunión, cliente nuevo» → etiquetas.
export function parseTagsInput(raw: unknown): Validation<string[]> {
  const tags = normalizeTags(typeof raw === "string" ? raw.split(",") : []);
  if (tags.length > TAGS_MAX) return { ok: false, error: `Máximo ${TAGS_MAX} etiquetas.` };
  if (tags.some((t) => chars(t) > TAG_MAX)) {
    return { ok: false, error: `Cada etiqueta admite hasta ${TAG_MAX} caracteres.` };
  }
  return { ok: true, value: tags };
}

export type PageFields = { title: string; body_md: string; tags: string[] };

export function validatePage(input: Record<string, unknown>): Validation<PageFields> {
  const title = text(input.title);
  if (!title) return { ok: false, error: "El título es obligatorio." };
  if (chars(title) > TITLE_MAX) return { ok: false, error: `El título admite hasta ${TITLE_MAX} caracteres.` };
  const body_md = typeof input.body_md === "string" ? input.body_md.replace(/\r\n?/g, "\n").trimEnd() : "";
  if (chars(body_md) > BODY_MAX) return { ok: false, error: `El texto admite hasta ${BODY_MAX} caracteres.` };
  const tags = parseTagsInput(input.tags);
  if (!tags.ok) return tags;
  return { ok: true, value: { title, body_md, tags: tags.value } };
}

export function validatePageCompany(input: Record<string, unknown>): Validation<string | null> {
  const raw = text(input.company_id);
  if (!raw) return { ok: true, value: null };
  const id = parseUuid(raw);
  return id ? { ok: true, value: id } : { ok: false, error: "Empresa no válida." };
}

// Plantillas que rellenan el cuerpo al crear.
export const TEMPLATES = {
  oferta: {
    label: "Oferta",
    body: [
      "# Oferta",
      "",
      "## Para quién",
      "",
      "## Problema que resolvemos",
      "",
      "## Qué incluye",
      "- ",
      "",
      "## Precio y condiciones",
      "",
      "## Siguiente paso",
    ].join("\n"),
  },
  reunion: {
    label: "Reunión",
    body: [
      "# Reunión",
      "",
      "**Fecha:** ",
      "**Asistentes:** ",
      "",
      "## Objetivo",
      "",
      "## Notas",
      "- ",
      "",
      "## Acuerdos",
      "- ",
      "",
      "## Próximos pasos",
      "1. ",
    ].join("\n"),
  },
  caso: {
    label: "Caso",
    body: [
      "# Caso",
      "",
      "## Cliente",
      "",
      "## Situación inicial",
      "",
      "## Qué hicimos",
      "- ",
      "",
      "## Resultados",
      "- ",
      "",
      "## Cita del cliente",
    ].join("\n"),
  },
} as const;

export type TemplateKey = keyof typeof TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

export function parseTemplate(raw: unknown): TemplateKey | null {
  const v = text(raw);
  return (TEMPLATE_KEYS as string[]).includes(v) ? (v as TemplateKey) : null;
}
