// Markdown mínimo propio (P1): títulos (#..######), negritas (**x**), cursivas
// (*x* o _x_), listas (- / * / 1.), enlaces [texto](http(s)://…) y párrafos.
// Seguridad: TODO el texto se escapa antes de dar formato; el único HTML que sale
// son las etiquetas fijas de aquí. Los enlaces solo aceptan http(s) y no hay
// atributos del usuario (el href va escapado y entre comillas dobles).

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

// Marcadores internos para enlaces ya construidos. Se quitan de la entrada
// antes de procesarla, así el usuario no puede fabricarlos.
const CONTROL = /[\u0000\u0001]/g;

function emphasis(escaped: string): string {
  return escaped
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, "<em>$1</em>")
    .replace(/(^|[^\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>");
}

// Formato en línea sobre texto SIN escapar. Devuelve HTML seguro.
export function renderInline(source: string): string {
  const raw = source.replace(CONTROL, "");
  const links: string[] = [];
  // Enlaces: [texto](url) con url http(s) sin espacios ni paréntesis. Se arman
  // aparte para que las cursivas no toquen la URL (p. ej. «_» en la ruta).
  const withMarks = raw.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/gi, (_m, label: string, url: string) => {
    links.push(`<a href="${escapeHtml(url)}" rel="noopener noreferrer nofollow">${emphasis(escapeHtml(label))}</a>`);
    return `\u0000${links.length - 1}\u0001`;
  });
  const html = emphasis(escapeHtml(withMarks));
  return html.replace(/\u0000(\d+)\u0001/g, (_m, i: string) => links[Number(i)] ?? "");
}

type Block =
  | { kind: "h"; level: number; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "p"; lines: string[] };

const HEADING = /^(#{1,6})\s+(.*?)\s*$/;
const UL_ITEM = /^\s*[-*+]\s+(.*)$/;
const OL_ITEM = /^\s*\d{1,9}[.)]\s+(.*)$/;

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const line of source.split("\n")) {
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({ kind: "h", level: h[1].length, text: h[2] });
      continue;
    }
    const item = UL_ITEM.exec(line) ?? OL_ITEM.exec(line);
    if (item) {
      const kind = UL_ITEM.test(line) ? "ul" : "ol";
      if (!current || current.kind !== kind) {
        flush();
        current = { kind, items: [] };
      }
      if (current.kind === "ul" || current.kind === "ol") current.items.push(item[1]);
      continue;
    }
    if (!current || current.kind !== "p") {
      flush();
      current = { kind: "p", lines: [] };
    }
    if (current.kind === "p") current.lines.push(line.trim());
  }
  flush();
  return blocks;
}

export function renderMarkdown(source: string): string {
  const clean = source.replace(/\r\n?/g, "\n").replace(CONTROL, "");
  return parseBlocks(clean)
    .map((b) => {
      if (b.kind === "h") return `<h${b.level}>${renderInline(b.text)}</h${b.level}>`;
      if (b.kind === "p") return `<p>${b.lines.map(renderInline).join("<br>")}</p>`;
      return `<${b.kind}>${b.items.map((i) => `<li>${renderInline(i)}</li>`).join("")}</${b.kind}>`;
    })
    .join("\n");
}
