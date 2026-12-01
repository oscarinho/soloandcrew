import { z } from "zod";
import type { Validation } from "@/lib/profile";

// A2: arreglo JSON de «element skeletons» de Excalidraw pegado desde una IA.
// Solo formas simples; sin imágenes, marcos, incrustados ni enlaces.
export const SKELETON_MAX_ELEMENTS = 500;
const TEXT_MAX = 2000;
const COORD = 100_000;

const color = z.string().regex(/^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|transparent)$/, "Color inválido");
const coord = z.number().min(-COORD).max(COORD);
const size = z.number().min(0).max(COORD);
const text = z.string().max(TEXT_MAX);
const id = z.string().min(1).max(100);

const style = {
  backgroundColor: color.optional(),
  strokeColor: color.optional(),
  strokeWidth: z.number().min(0).max(20).optional(),
  strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
  fillStyle: z.enum(["hachure", "cross-hatch", "solid", "zigzag"]).optional(),
};

const label = z.strictObject({ text, fontSize: z.number().min(1).max(200).optional() });
// Extremo de una flecha: un elemento ya existente en el arreglo (id) o una forma nueva.
const endpoint = z.strictObject({
  id: id.optional(),
  type: z.enum(["rectangle", "ellipse", "diamond", "text"]).optional(),
  x: coord.optional(), y: coord.optional(), width: size.optional(), height: size.optional(),
  text: text.optional(),
});

const base = { id: id.optional(), x: coord, y: coord, width: size.optional(), height: size.optional(), ...style };
const shape = (type: "rectangle" | "ellipse" | "diamond") =>
  z.strictObject({ type: z.literal(type), ...base, label: label.optional() });
const connector = (type: "arrow" | "line") =>
  z.strictObject({ type: z.literal(type), ...base, start: endpoint.optional(), end: endpoint.optional(), label: label.optional() });

const element = z.discriminatedUnion("type", [
  shape("rectangle"), shape("ellipse"), shape("diamond"),
  z.strictObject({ type: z.literal("text"), ...base, text, fontSize: z.number().min(1).max(200).optional() }),
  connector("arrow"), connector("line"),
]);

export type SkeletonElement = z.infer<typeof element>;

const FORBIDDEN = ["image", "frame", "magicframe", "embeddable", "iframe"];

export function parseSkeleton(raw: string): Validation<SkeletonElement[]> {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "El resultado no es un JSON válido." };
  }
  if (!Array.isArray(data) || data.length === 0) return { ok: false, error: "Pega un arreglo JSON con al menos un elemento." };
  if (data.length > SKELETON_MAX_ELEMENTS) return { ok: false, error: `Se admiten hasta ${SKELETON_MAX_ELEMENTS} elementos.` };
  for (const item of data) {
    const type = (item as { type?: unknown } | null)?.type;
    if (typeof type === "string" && FORBIDDEN.includes(type)) {
      return { ok: false, error: `El tipo «${type}» no está permitido. Usa rectangle, ellipse, diamond, text, arrow o line.` };
    }
    if (item && typeof item === "object" && "link" in item) return { ok: false, error: "Los enlaces (link) no están permitidos." };
  }
  const parsed = z.array(element).safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue.path.length ? ` (${issue.path.join(".")})` : "";
    return { ok: false, error: `Elemento no válido${path}: ${issue.message}` };
  }
  return { ok: true, value: parsed.data };
}
