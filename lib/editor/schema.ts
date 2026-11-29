import { IMAGE_BUCKETS, type ImageBucket } from "./assets";
import { normalizeHex } from "./colors";
import { DEFAULT_FONT, isFont, type Font } from "./fonts";
import { isDesignSize, PRESETS, type Preset } from "./presets";

// Documento JSON de un diseño. Igual que el check de la base: objeto con version, width, height y layers.
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const MAX_DATA_URL_BYTES = 200 * 1024;
export const MAX_LAYERS = 500;
const MAX_TEXT = 5000;
const MAX_COORD = 100_000;

type BaseLayer = {
  id: string; x: number; y: number; width: number; height: number; rotation: number; locked?: boolean;
};
export type TextLayer = BaseLayer & {
  type: "text"; text: string; fontFamily: Font; fontSize: number; fontWeight: "normal" | "bold";
  fill: string; align: "left" | "center" | "right";
};
// La imagen es una referencia a Storage; un data-URL solo se acepta si es pequeño.
export type ImageLayer = BaseLayer & { type: "image" } & ({ bucket: ImageBucket; path: string } | { src: string });
export type ShapeLayer = BaseLayer & {
  type: "shape"; shape: "rect" | "ellipse" | "line"; fill: string; stroke: string; strokeWidth: number;
};
export type Layer = TextLayer | ImageLayer | ShapeLayer;
export type DesignDocument = { version: 1; width: number; height: number; background: string; layers: Layer[] };

export class DocumentError extends Error {
  constructor(public reason: "invalid" | "too_large" | "image_too_large") {
    super(reason);
  }
}

export function documentBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value) ?? "").length;
}

export function emptyDocument(preset: Preset, size?: { width: number; height: number }): DesignDocument {
  const dims = preset === "custom" ? size : PRESETS[preset];
  if (!dims || !isDesignSize(dims.width) || !isDesignSize(dims.height)) throw new DocumentError("invalid");
  return { version: 1, width: dims.width, height: dims.height, background: "#ffffff", layers: [] };
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const finite = (value: unknown, min: number, max: number): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
const layerId = /^[A-Za-z0-9_-]{1,64}$/;
// Ruta de Storage relativa, con caracteres seguros y sin segmentos «..».
const storagePath = /^[A-Za-z0-9][A-Za-z0-9._ -]*(\/[A-Za-z0-9][A-Za-z0-9._ -]*){1,4}$/;
const dataUrl = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;

function sanitizeLayer(raw: unknown): Layer | null {
  if (!record(raw) || typeof raw.id !== "string" || !layerId.test(raw.id)) return null;
  const x = finite(raw.x, -MAX_COORD, MAX_COORD);
  const y = finite(raw.y, -MAX_COORD, MAX_COORD);
  const width = finite(raw.width, 0, MAX_COORD);
  const height = finite(raw.height, 0, MAX_COORD);
  if (x === null || y === null || width === null || height === null) return null;
  const base: BaseLayer = { id: raw.id, x, y, width, height, rotation: finite(raw.rotation, -360, 360) ?? 0 };
  if (raw.locked === true) base.locked = true;

  if (raw.type === "text") {
    if (typeof raw.text !== "string") return null;
    return {
      ...base, type: "text", text: raw.text.slice(0, MAX_TEXT),
      fontFamily: isFont(raw.fontFamily) ? raw.fontFamily : DEFAULT_FONT,
      fontSize: finite(raw.fontSize, 1, 1000) ?? 48,
      fontWeight: raw.fontWeight === "bold" ? "bold" : "normal",
      fill: normalizeHex(raw.fill) ?? "#000000",
      align: raw.align === "center" || raw.align === "right" ? raw.align : "left",
    };
  }
  if (raw.type === "image") {
    if (typeof raw.src === "string") {
      if (!raw.src.startsWith("data:")) return null;
      if (raw.src.length > MAX_DATA_URL_BYTES) throw new DocumentError("image_too_large");
      return dataUrl.test(raw.src) ? { ...base, type: "image", src: raw.src } : null;
    }
    if (!(IMAGE_BUCKETS as readonly unknown[]).includes(raw.bucket)) return null;
    if (typeof raw.path !== "string" || raw.path.length > 400 || !storagePath.test(raw.path)
      || raw.path.split("/").some((part) => part === "." || part === "..")) return null;
    return { ...base, type: "image", bucket: raw.bucket as ImageBucket, path: raw.path };
  }
  if (raw.type === "shape") {
    if (raw.shape !== "rect" && raw.shape !== "ellipse" && raw.shape !== "line") return null;
    return {
      ...base, type: "shape", shape: raw.shape,
      fill: normalizeHex(raw.fill) ?? "#e5e7eb",
      stroke: normalizeHex(raw.stroke) ?? "#1f2937",
      strokeWidth: finite(raw.strokeWidth, 0, 100) ?? 0,
    };
  }
  return null;
}

// Descarta claves ajenas y capas desconocidas o mal formadas. Falla si el documento
// supera 5 MB o si una imagen llega como data-URL de más de 200 KB (hay que subirla a Storage).
export function sanitizeDocument(raw: unknown): DesignDocument {
  if (!record(raw)) throw new DocumentError("invalid");
  if (documentBytes(raw) > MAX_DOCUMENT_BYTES) throw new DocumentError("too_large");
  if (raw.version !== 1 || !isDesignSize(raw.width) || !isDesignSize(raw.height) || !Array.isArray(raw.layers)) {
    throw new DocumentError("invalid");
  }
  const seen = new Set<string>();
  const layers: Layer[] = [];
  for (const item of raw.layers.slice(0, MAX_LAYERS)) {
    const layer = sanitizeLayer(item);
    if (layer && !seen.has(layer.id)) {
      seen.add(layer.id);
      layers.push(layer);
    }
  }
  return {
    version: 1, width: raw.width, height: raw.height,
    background: normalizeHex(raw.background) ?? "#ffffff", layers,
  };
}

export const DESIGN_TITLE_MAX = 160;
export const TEMPLATE_NAME_MAX = 120;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

// Igual que los checks de la base: texto sin espacios en los extremos, de 1 a max caracteres.
export function cleanName(input: unknown, max: number): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  return value && Array.from(value).length <= max && !value.includes("\0") ? value : null;
}

export function isExpectedVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2_147_483_647;
}
