import { BODY_MAX, charCount, TITLE_MAX } from "@/lib/content/validation";
import type { Validation } from "@/lib/profile";

export type MarkdownPiece = { title: string; body: string };

export function parsePiece(md: string): Validation<MarkdownPiece> {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const index = lines.findIndex((line) => /^# /.test(line));
  const title = index === -1 ? "" : lines[index].slice(2).trim();
  if (!title) return { ok: false, error: "Falta un título (# …)." };
  if (charCount(title) > TITLE_MAX) return { ok: false, error: `El título admite hasta ${TITLE_MAX} caracteres.` };

  const body = [...lines.slice(0, index), ...lines.slice(index + 1)].join("\n").trim();
  if (charCount(body) > BODY_MAX) return { ok: false, error: `El texto admite hasta ${BODY_MAX} caracteres.` };
  return { ok: true, value: { title, body } };
}

export function pieceMarkdown({ title, body }: MarkdownPiece): string {
  return `# ${title.replace(/[\r\n]+/g, " ")}\n\n${body}\n`;
}
