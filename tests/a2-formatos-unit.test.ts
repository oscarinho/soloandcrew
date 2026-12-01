import { describe, expect, it } from "vitest";
import { extractBlock } from "@/lib/byoai/extract";
import { parseDesignDocument, mergeLayers } from "@/lib/byoai/formats/design-document";
import { parseSkeleton } from "@/lib/byoai/formats/excalidraw-skeleton";
import { parseInteraction } from "@/lib/byoai/formats/interaction";
import { cleanMarkdown, parseMarkdownDoc } from "@/lib/byoai/formats/markdown-doc";
import { parsePiece } from "@/lib/byoai/formats/markdown-piece";
import { parseMermaid } from "@/lib/byoai/formats/mermaid";
import { parseTasks } from "@/lib/byoai/formats/tasks";
import { BYOAI_TEMPLATES, type ByoaiFormat } from "@/lib/byoai/templates";

const rect = { type: "rectangle", x: 0, y: 0, width: 10, height: 10 };
const skeleton = (value: unknown) => parseSkeleton(JSON.stringify(value));
const layer = (extra: object) => ({ id: "a", x: 0, y: 0, width: 10, height: 10, rotation: 0, ...extra });
const design = (layers: unknown[]) => JSON.stringify({ version: 1, width: 1080, height: 1080, background: "#fff", layers });

describe("A2 skeleton de Excalidraw", () => {
  it("rechaza tipos prohibidos, link, exceso de elementos, colores y claves extra", () => {
    expect(skeleton([{ ...rect, type: "image" }])).toMatchObject({ ok: false });
    expect(skeleton([{ ...rect, type: "iframe" }])).toMatchObject({ ok: false });
    expect(skeleton([{ ...rect, link: "https://example.com" }])).toMatchObject({ ok: false });
    expect(skeleton(Array.from({ length: 501 }, () => rect))).toMatchObject({ ok: false });
    expect(skeleton([{ ...rect, backgroundColor: "red" }])).toMatchObject({ ok: false });
    expect(skeleton([{ ...rect, extra: 1 }])).toMatchObject({ ok: false });
    expect(skeleton([{ ...rect, x: 100_001 }])).toMatchObject({ ok: false });
    expect(skeleton([{ type: "text", x: 0, y: 0, text: "a".repeat(2001) }])).toMatchObject({ ok: false });
    expect(parseSkeleton("no json")).toMatchObject({ ok: false });
  });

  it("acepta colores válidos y extremos de flecha", () => {
    expect(skeleton([
      { ...rect, id: "r", backgroundColor: "#0f0", strokeColor: "transparent" },
      { type: "arrow", x: 20, y: 5, start: { id: "r" }, end: { type: "ellipse", x: 50, y: 5 } },
    ])).toMatchObject({ ok: true });
  });
});

describe("A2 Mermaid", () => {
  it("rechaza vacío y más de 20 000 caracteres", () => {
    expect(parseMermaid("  \n ")).toMatchObject({ ok: false });
    expect(parseMermaid("a".repeat(20_001))).toMatchObject({ ok: false });
    expect(parseMermaid("flowchart TD\nA-->B")).toEqual({ ok: true, value: "flowchart TD\nA-->B" });
  });
});

describe("A2 documento de diseño", () => {
  it("descarta capas image y avisa del número", () => {
    const parsed = parseDesignDocument(design([
      layer({ id: "t", type: "text", text: "Hola" }),
      layer({ id: "i", type: "image", bucket: "design-assets", path: "x/y.png" }),
      layer({ id: "i2", type: "image", src: "data:image/png;base64,AAAA" }),
      layer({ id: "s", type: "shape", shape: "rect" }),
    ]));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.discardedImages).toBe(2);
    expect(parsed.value.document.layers.map((item) => item.type)).toEqual(["text", "shape"]);
  });

  it("rechaza más de 5 MB, layers ausente y SVG", () => {
    expect(parseDesignDocument(design([layer({ type: "text", text: "a".repeat(5 * 1024 * 1024) })]))).toMatchObject({ ok: false });
    expect(parseDesignDocument(JSON.stringify({ version: 1, width: 10, height: 10 }))).toMatchObject({ ok: false });
    expect(parseDesignDocument("<svg></svg>")).toMatchObject({ ok: false });
  });

  it("sustituye o añade capas sin repetir ids", () => {
    const base = parseDesignDocument(design([layer({ type: "text", text: "A" })]));
    if (!base.ok) throw new Error("base");
    const doc = base.value.document;
    const added = mergeLayers(doc, doc.layers, "add");
    expect(added.ok && new Set(added.value.layers.map((item) => item.id)).size).toBe(2);
    const replaced = mergeLayers(doc, [], "replace");
    expect(replaced).toMatchObject({ ok: true, value: { layers: [] } });
  });
});

describe("A2 Markdown", () => {
  it("quita HTML, comentarios y enlaces peligrosos y conserva el formato", () => {
    const { markdown } = cleanMarkdown([
      "# Título", "", "<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "<!-- oculto -->",
      "- uno", "- dos", "", "[mal](javascript:alert(1)) y [bien](https://example.com/a) y [rel](/ruta)",
      "[x]: javascript:alert(2)", "![logo](https://example.com/i.png)",
    ].join("\n"));
    expect(markdown).not.toMatch(/script|onerror|<img|<!--|javascript:|alert/i);
    expect(markdown).toContain("# Título");
    expect(markdown).toContain("- uno\n- dos");
    expect(markdown).toContain("[bien](https://example.com/a)");
    expect(markdown).toContain("[rel](/ruta)");
    expect(markdown).toContain("mal y");
  });

  it("no se deja engañar por etiquetas anidadas ni esquemas disfrazados", () => {
    expect(cleanMarkdown("<scr<b>ipt>x</scr</b>ipt>").markdown).not.toMatch(/<\/?script/i);
    expect(cleanMarkdown("[a](java\tscript:alert(1))").markdown).toBe("a");
    expect(cleanMarkdown("[a](&#106;avascript:alert(1))").markdown).toBe("a");
    expect(cleanMarkdown("[a](data:text/html;base64,AAAA)").markdown).toBe("a");
    expect(cleanMarkdown("<https://example.com>").markdown).toBe("<https://example.com>");
  });

  it("valida longitud y vacío", () => {
    expect(parseMarkdownDoc("a".repeat(100_001))).toMatchObject({ ok: false });
    expect(parseMarkdownDoc("<!-- nada -->")).toMatchObject({ ok: false });
    expect(parseMarkdownDoc("# Hola")).toMatchObject({ ok: true, value: { markdown: "# Hola" } });
  });
});

const validators: Record<ByoaiFormat, (text: string) => { ok: boolean }> = {
  markdown: parsePiece,
  tasks: (text) => { const parsed = parseTasks(text); return { ok: !parsed.error && parsed.rows.length > 0 }; },
  contacts_csv: (text) => ({ ok: text.startsWith("nombre,correo") }),
  interaction_json: parseInteraction,
  excalidraw_skeleton: parseSkeleton,
  mermaid: parseMermaid,
  design_document: parseDesignDocument,
  markdown_doc: parseMarkdownDoc,
};

describe("A2 plantillas", () => {
  it.each(BYOAI_TEMPLATES.map((template) => [template.id, template] as const))("el ejemplo de «%s» pasa su validador", (_id, template) => {
    expect(validators[template.format](template.example)).toMatchObject({ ok: true });
    const language = ({ markdown: "markdown", markdown_doc: "markdown", mermaid: "mermaid", tasks: "csv", contacts_csv: "csv" } as Partial<Record<ByoaiFormat, string>>)[template.format] ?? "json";
    expect(extractBlock("```" + language + "\n" + template.example + "\n```", template.format)).toEqual({ ok: true, value: template.example });
  });
});
