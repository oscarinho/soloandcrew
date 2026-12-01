import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { CONTENT_BRAND_SLUG, CHANNELS, validateContent, type ContentFields } from "./validation";
import { assembleBody, type TechnicalSections } from "./technical-template";
import { safeTimezone } from "./time";

const optionalMetadata = z.unknown().optional();
const ignored = { _notas: optionalMetadata, _error: optionalMetadata, visual: optionalMetadata };
const plainText = z.string().refine(
  (value) => !value.includes("\0") && value.isWellFormed(),
  "El texto contiene caracteres no válidos.",
);
const template = z.object({
  problema: plainText,
  que_hace_claude: plainText,
  decision_integracion: plainText,
  riesgos_gobierno: plainText,
  encargo: plainText,
  cta: plainText,
} satisfies Record<keyof TechnicalSections, typeof plainText>).strict();

const piece = z.object({
  ...ignored,
  brand: z.string().regex(CONTENT_BRAND_SLUG, "Slug de marca no válido."),
  channel: z.enum(CHANNELS, { error: "Canal no válido." }),
  status: z.enum(["idea", "borrador"], { error: "El estado debe ser idea o borrador." }).optional(),
  title: plainText,
  body: plainText,
  planned_for: z.string().refine(isIsoDate, "La fecha planificada no es válida.").optional(),
  timezone: z.string().min(1).max(64)
    .refine((tz) => !/^[+-]/.test(tz) && safeTimezone(tz) === tz, "Zona horaria IANA no válida.")
    .optional(),
  template: template.optional(),
}).strict();

const envelope = z.object({
  ...ignored,
  version: z.literal(1),
  pieces: z.array(z.unknown()).min(1).max(20),
}).strict();

export type ImportRow = ContentFields & { index: number; brand: string };
export type SkippedPiece = { index: number; error: string };

// Los índices son de base cero. Solo un error de raíz interrumpe todo el lote.
export function parseContentImport(pasted: string): { rows: ImportRow[]; skipped: SkippedPiece[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(pasted);
  } catch {
    throw new Error("El texto no es JSON válido.");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Pega un objeto de pieza o un lote JSON con versión 1.");
  }

  let pieces: unknown[] = [raw];
  if ("version" in raw || "pieces" in raw) {
    const parsed = envelope.safeParse(raw);
    if (!parsed.success) throw new Error("El lote debe tener versión 1 y entre 1 y 20 piezas.");
    pieces = parsed.data.pieces;
  }

  const rows: ImportRow[] = [];
  const skipped: SkippedPiece[] = [];
  pieces.forEach((candidate, index) => {
    const parsed = piece.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const error = issue.code === "unrecognized_keys"
        ? `Campos no permitidos: ${issue.keys.join(", ")}.`
        : `Campo inválido (${issue.path.join(".") || "pieza"}). ${issue.code === "custom" || issue.code === "invalid_value" || issue.code === "invalid_format" ? issue.message : ""}`.trim();
      skipped.push({ index, error });
      return;
    }

    const { brand, body, template, planned_for, timezone, title, channel, status } = parsed.data;
    let text = body;
    if (!body.trim()) {
      try {
        text = template ? assembleBody(template) : "";
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        skipped.push({ index, error: error.message });
        return;
      }
      if (!text) {
        skipped.push({ index, error: "Escribe un cuerpo o completa al menos una sección de la plantilla." });
        return;
      }
    }
    const validated = validateContent({ title, channel, status, body: text, planned_date: planned_for }, timezone);
    if (validated.ok) rows.push({ index, brand, ...validated.value });
    else skipped.push({ index, error: validated.error });
  });
  return { rows, skipped };
}
