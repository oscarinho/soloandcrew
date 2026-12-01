import type { Validation } from "@/lib/profile";
import type { ByoaiFormat } from "./templates";

export const PASTED_MAX = 100_000;

const languages: Record<ByoaiFormat, readonly string[]> = {
  markdown: ["markdown", "md"],
  tasks: ["csv", "json"],
  contacts_csv: ["csv"],
  interaction_json: ["json"],
  excalidraw_skeleton: ["json"],
  mermaid: ["mermaid"],
  design_document: ["json"],
  markdown_doc: ["markdown", "md"],
};

export function extractBlock(pasted: unknown, format: ByoaiFormat): Validation<string> {
  if (typeof pasted !== "string") {
    return { ok: false, error: "Pega el resultado para revisarlo." };
  }
  if (pasted.length > PASTED_MAX) {
    return { ok: false, error: "El resultado admite hasta 100 000 caracteres." };
  }

  if (!pasted.trim()) return { ok: false, error: "Pega el resultado para revisarlo." };

  const text = pasted.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let fence: { start: number; length: number; language: string } | null = null;
  for (const [index, line] of lines.entries()) {
    if (fence) {
      const closing = /^\s*(`{3,})\s*$/.exec(line);
      if (closing && closing[1].length >= fence.length) {
        if (languages[format].includes(fence.language)) {
          return { ok: true, value: lines.slice(fence.start, index).join("\n").trim() };
        }
        fence = null;
      }
      continue;
    }
    const opening = /^\s*(`{3,})\s*([\w-]*)\s*$/.exec(line);
    if (opening) fence = { start: index + 1, length: opening[1].length, language: opening[2].toLowerCase() };
  }

  return { ok: true, value: text.trim() };
}
