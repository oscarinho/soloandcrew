import { documentTags } from "@/lib/documentos/validation";

function scalar(raw: string): string | null {
  const text = raw.trim();
  if (!text || /^[&*!|>{[\]@%]/.test(text)) return null;
  if (text.startsWith('"')) {
    try {
      const value: unknown = JSON.parse(text);
      return typeof value === "string" ? value : null;
    } catch {
      return null;
    }
  }
  if (text.startsWith("'")) return text.endsWith("'") ? text.slice(1, -1).replace(/''/g, "'") : null;
  return text.replace(/\s+#.*$/, "").trim();
}

function list(text: string, comma: boolean): string[] {
  const body = text.trim();
  if (body.startsWith("[") && body.endsWith("]")) {
    try {
      const value: unknown = JSON.parse(body);
      if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value;
    } catch {
      // YAML admite elementos de lista sin comillas.
    }
    return body.slice(1, -1).split(",").flatMap((item) => scalar(item) ?? []);
  }
  const value = scalar(body);
  return value === null ? [] : comma ? value.split(",") : [value];
}

export function parseFrontmatter(source: string) {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const result = { markdown: text, title: "", tags: [] as string[], aliases: [] as string[], warnings: [] as string[] };
  const header = /^---[ \t]*\n([\s\S]*?)^---[ \t]*(?:\n|$)/m.exec(text);
  if (!header || header.index !== 0) return result;
  result.markdown = text.slice(header[0].length);
  const lines = header[1].split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const field = /^([a-z_][\w-]*):[ \t]*(.*)$/i.exec(line);
    if (!field) {
      result.warnings.push("Se ignoró una línea de frontmatter.");
      continue;
    }
    const [, key, raw] = field;
    const items: string[] = [];
    while (i + 1 < lines.length && /^[ \t]*-[ \t]+/.test(lines[i + 1])) {
      const item = scalar(lines[++i].replace(/^[ \t]*-[ \t]+/, ""));
      if (item === null) result.warnings.push('Se ignoró un valor de «' + key + '».');
      else items.push(item);
    }
    if (key === "title") {
      const title = scalar(raw);
      if (title !== null) result.title = title;
      else result.warnings.push('Se ignoró un valor de «title».');
    } else if (key === "tags" || key === "aliases") {
      const values = [...items, ...list(raw, key === "tags")];
      if (raw && !values.length && raw !== "[]") result.warnings.push('Se ignoró un valor de «' + key + '».');
      for (const value of values) {
        if (key === "aliases") {
          if (value.trim()) result.aliases.push(value.trim());
          continue;
        }
        const tag = value.trim().toLowerCase();
        if (!tag || tag.includes(",") || !documentTags(tag)) result.warnings.push('Se descartó una etiqueta de «' + value + '».');
        else if (!result.tags.includes(tag)) {
          if (result.tags.length < 20) result.tags.push(tag);
          else result.warnings.push("Se descartó una etiqueta por superar el máximo de 20.");
        }
      }
    } else {
      result.warnings.push('Se ignoró el campo «' + key + '».');
    }
  }
  return result;
}
