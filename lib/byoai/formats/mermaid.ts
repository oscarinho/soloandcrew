import type { Validation } from "@/lib/profile";

// A2: texto Mermaid pegado desde una IA. La conversión a formas de Excalidraw ocurre en el navegador.
export const MERMAID_MAX = 20_000;
export const MERMAID_MAX_EDGES = 300;
export const MERMAID_FILES_ERROR = "Ese tipo de diagrama no se puede editar; usa flowchart, sequence, class, ER o state";

export function parseMermaid(raw: string): Validation<string> {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return { ok: false, error: "Pega el texto del diagrama Mermaid." };
  if (text.length > MERMAID_MAX) return { ok: false, error: "El diagrama admite hasta 20 000 caracteres." };
  return { ok: true, value: text };
}
