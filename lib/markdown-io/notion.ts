import { parseCsv } from "@/lib/csv";
import type { PartialBlock } from "@blocknote/core";
import { inlineLink, linkDestination, outsideCode, relativeTarget } from "./obsidian";

export function stripNotionId(name: string): string {
  return name.replace(/(.+?) [a-f0-9]{32}(?=(?:\.[^.]+)?$)/i, "$1");
}

export function rewriteMarkdownLinks(
  markdown: string,
  source: string,
  resolve: (path: string) => string | undefined,
  unresolved: string[],
) {
  return outsideCode(markdown, (part) => part.replace(inlineLink, (match, embed: string, label: string, target: string) => {
    const destination = linkDestination(target);
    if (destination.startsWith("#") || destination.startsWith("?")) return match;
    const path = relativeTarget(source, destination);
    if (embed || !path || !/\.(md|csv)$/i.test(path)) return match;
    const href = resolve(path);
    if (href) return "[" + label + "](" + href + ")";
    unresolved.push(destination);
    return label;
  }));
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function notionCallouts(markdown: string) {
  return outsideCode(markdown, (part) => part.replace(/<aside\b[^>]*>([\s\S]*?)<\/aside\s*>/gi, (_match, body: string) => {
    const lines = body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<br\s*\/?>|<\/(?:p|div|li)\s*>/gi, "\n")
      .replace(/<[^>]+>/g, "").replace(/&([a-z]+);/gi, (entity, key: string) => entities[key] ?? entity)
      .trim().split(/\r?\n/);
    return "\n\n" + lines.map((line) => "> " + line.trim()).join("\n") + "\n\n";
  }));
}

export function notionTable(csv: string): { block: PartialBlock } | { error: string } {
  const parsed = parseCsv(csv, { maxRows: 199 });
  if (!parsed.ok) return { error: parsed.error };
  if (parsed.value.headers.length > 20) return { error: "La tabla admite hasta 20 columnas." };
  return {
    block: {
      type: "table",
      content: {
        type: "tableContent",
        headerRows: 1,
        rows: [parsed.value.headers, ...parsed.value.rows].map((cells) => ({ cells })),
      },
    },
  };
}
