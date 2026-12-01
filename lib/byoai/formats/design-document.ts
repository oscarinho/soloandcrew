import { DocumentError, MAX_DOCUMENT_BYTES, MAX_LAYERS, sanitizeDocument, type DesignDocument, type Layer } from "@/lib/editor/schema";
import type { Validation } from "@/lib/profile";

// A2: documento de diseño v1 pegado desde una IA. Las imágenes no entran por aquí (Biblioteca).
export type ParsedDesign = { document: DesignDocument; discardedImages: number };

export function parseDesignDocument(raw: string): Validation<ParsedDesign> {
  if (new TextEncoder().encode(raw).length > MAX_DOCUMENT_BYTES) return { ok: false, error: "El diseño supera 5 MB." };
  if (raw.trimStart().startsWith("<")) return { ok: false, error: "No se admite SVG; pega el JSON del diseño." };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "El resultado no es un JSON válido." };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return { ok: false, error: "El diseño debe ser un objeto JSON." };
  const record = data as Record<string, unknown>;
  if (!Array.isArray(record.layers)) return { ok: false, error: "Falta «layers» (un arreglo de capas)." };

  const kept = record.layers.filter((layer) => (layer as { type?: unknown } | null)?.type !== "image");
  const discardedImages = record.layers.length - kept.length;
  try {
    return { ok: true, value: { document: sanitizeDocument({ ...record, layers: kept }), discardedImages } };
  } catch (error) {
    if (error instanceof DocumentError && error.reason === "too_large") return { ok: false, error: "El diseño supera 5 MB." };
    return { ok: false, error: "El diseño no es válido: revisa version (1), width, height y layers." };
  }
}

// «replace» sustituye las capas (conserva tamaño y fondo del lienzo); «add» las añade encima con ids nuevos si chocan.
export function mergeLayers(current: DesignDocument, incoming: Layer[], mode: "replace" | "add"): Validation<DesignDocument> {
  if (mode === "replace") return { ok: true, value: { ...current, layers: incoming } };
  const used = new Set(current.layers.map((layer) => layer.id));
  const added = incoming.map((layer) => {
    let id = layer.id;
    while (used.has(id)) id = `${layer.id.slice(0, 50)}-${crypto.randomUUID().slice(0, 8)}`;
    used.add(id);
    return id === layer.id ? layer : { ...layer, id };
  });
  if (current.layers.length + added.length > MAX_LAYERS) {
    return { ok: false, error: `El diseño admite hasta ${MAX_LAYERS} capas.` };
  }
  return { ok: true, value: { ...current, layers: [...current.layers, ...added] } };
}
