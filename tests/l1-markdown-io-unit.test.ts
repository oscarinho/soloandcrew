import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { build } from "vite";
import { describe, expect, it } from "vitest";
import { exportStem } from "@/lib/markdown-io/export";
import { parseFrontmatter } from "@/lib/markdown-io/frontmatter";
import { markdownSources, planMarkdown } from "@/lib/markdown-io/import";
import { notionCallouts, notionTable, stripNotionId } from "@/lib/markdown-io/notion";
import { rewriteWikilinks } from "@/lib/markdown-io/obsidian";
import { buildImportTree } from "@/lib/markdown-io/tree";
import { readZip } from "@/lib/markdown-io/zip";

describe("ZIP de Markdown", () => {
  it.each(["../evil.md", "/abs.md", "C:\\evil.md", "a/../evil.md", "mal\u0001.md"])(
    "rechaza el ZIP completo si contiene %s",
    (path) => expect(() => readZip(zipSync({ "Bueno.md": strToU8("Nota"), [path]: strToU8("No") }))).toThrow("ruta"),
  );

  it("rechaza una tasa superior a 100:1 aunque el archivo sea oculto", () => {
    expect(() => readZip(zipSync({ ".oculto.md": new Uint8Array(2_000_000), "Bueno.md": strToU8("Nota") }))).toThrow("100:1");
  });

  it("rechaza más de 2 000 entradas", () => {
    const files = Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [i + ".md", new Uint8Array()]));
    expect(() => readZip(zipSync(files))).toThrow("2 000");
  });

  it("omite archivos ocultos y lee los Markdown restantes", () => {
    const archive = zipSync({
      ".obsidian/config": strToU8("config"), ".trash/x.md": strToU8("x"),
      "__MACOSX/x.md": strToU8("x"), "A/.oculto.md": strToU8("x"), "A/Nota.md": strToU8("texto"),
    });
    const files = readZip(archive);
    expect([...files.keys()]).toEqual(["A/Nota.md"]);
    expect(new TextDecoder().decode(files.get("A/Nota.md"))).toBe("texto");
  });

  it("conserva carpetas vacías explícitas", () => {
    const source = markdownSources(readZip(zipSync({ "Vacía/": new Uint8Array() })));
    expect(planMarkdown(source, "obsidian", []).roots[0]?.title).toBe("Vacía");
  });

  it("rechaza datos con un CRC diferente al declarado", () => {
    const zip = zipSync({ "Nota.md": strToU8("Nota") }, { level: 0 });
    zip[30 + "Nota.md".length] ^= 1;
    expect(() => readZip(zip)).toThrow("dañado");
  });

  it("rechaza tamaños declarados menores que la salida real", () => {
    const zip = zipSync({ "Nota.md": strToU8("texto".repeat(30)) });
    const data = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const central = data.getUint32(zip.length - 22 + 16, true);
    const local = data.getUint32(central + 42, true);
    data.setUint32(local + 22, 1, true);
    data.setUint32(central + 24, 1, true);
    expect(() => readZip(zip)).toThrow("dañado");
  });
});

describe("Frontmatter de Markdown", () => {
  it("conserva Markdown sin cabecera y solo acepta una cabecera inicial", () => {
    const markdown = "# Nota\n\n---\ntitle: Otra\n---\n";
    expect(parseFrontmatter(markdown)).toEqual({ markdown, title: "", tags: [], aliases: [], warnings: [] });
  });

  it("lee título, etiquetas en lista, texto y alias", () => {
    const note = parseFrontmatter("---\ntitle: 'Reunión'\ntags:\n - Plan\n - Equipo\naliases: [Acta, Nota]\n---\n# Contenido");
    expect(note).toMatchObject({ title: "Reunión", tags: ["plan", "equipo"], aliases: ["Acta", "Nota"], markdown: "# Contenido" });
    expect(parseFrontmatter("---\ntags: Uno,DOS, uno\n---\n").tags).toEqual(["uno", "dos"]);
  });

  it("avisa de anclas, multilinea y etiquetas inválidas", () => {
    const note = parseFrontmatter("---\ncampo: &nombre\naliases: *nombre\ntitle: |\n  Texto\ntags:\n - VÁLIDA\n - " + "X".repeat(41) + "\n---\n# Sigue");
    expect(note.tags).toEqual(["válida"]);
    expect(note.aliases).toEqual([]);
    expect(note.title).toBe("");
    expect(note.warnings.length).toBeGreaterThanOrEqual(4);
  });
});

describe("Enlaces y árbol", () => {
  it("genera nombres de exportación válidos para títulos reservados", () => {
    expect(exportStem("__MACOSX")).toBe("___MACOSX");
    expect(exportStem("AUX.md")).toBe("_AUX.md");
    expect(exportStem("… Informe")).toBe("… Informe");
  });

  it("resuelve ruta, alias, encabezado y referencia de bloque", () => {
    const link = "/espacio/documentos/id";
    const result = rewriteWikilinks("[[Nota]] [[Nota|alias]] [[Carpeta/Nota]] [[Nota#Sección]] [[Nota#^bloque]] [[Ausente|x]]",
      (target) => ["Nota", "Carpeta/Nota"].includes(target) ? link : undefined);
    expect(result.markdown).toBe("[Nota](" + link + ") [alias](" + link + ") [Carpeta/Nota](" + link + ") [Nota](" + link + ") [Nota](" + link + ") x");
    expect(result.unresolved).toEqual(["Ausente"]);
  });

  it("quita únicamente el sufijo de Notion y conserva un hash como nombre", () => {
    const hash = "12ab".repeat(8);
    expect(stripNotionId("Reunión " + hash + ".md")).toBe("Reunión.md");
    expect(stripNotionId("Carpeta " + hash)).toBe("Carpeta");
    expect(stripNotionId("Reunión.md")).toBe("Reunión.md");
    expect(stripNotionId(hash + ".md")).toBe(hash + ".md");
    expect(stripNotionId(hash)).toBe(hash);
  });

  it("fusiona nota y carpeta conservando el título y ordena los hijos", () => {
    const roots = buildImportTree([{ path: "Carpeta/B.md" }, { path: "Carpeta/A.md" }, { path: "Carpeta.md", title: "Índice" }], "notion");
    expect(roots).toHaveLength(1);
    expect(roots[0]).toMatchObject({ key: "notion:Carpeta/", title: "Índice", source: "Carpeta.md" });
    expect(roots[0].children.map(({ title, position }) => [title, position])).toEqual([["A", 1000], ["B", 2000]]);
  });

  it("convierte callouts, resuelve enlaces de Notion y admite CSV como tabla", () => {
    const hash = "f2ab".repeat(8);
    const path = "Reunión " + hash + ".md";
    const source = markdownSources(new Map([
      ["Índice.md", strToU8("<aside>📌 <b>Atención</b><br>Otro</aside>\n\n[Acta](" + encodeURIComponent(path) + ")")],
      [path, strToU8("# Notas")], ["Directorio.csv", strToU8("Nombre,Nota\nEquipo,Hola")],
    ]));
    const plan = planMarkdown(source, "notion", ["Directorio.csv"]);
    expect(plan.roots.map(({ title }) => title)).toEqual(["Directorio", "Índice", "Reunión"]);
    expect(plan.render("Índice.md", (target) => target === path ? "/espacio/documentos/id" : undefined, () => undefined).markdown)
      .toBe("> 📌 Atención\n> Otro\n\n[Acta](/espacio/documentos/id)");
    expect(notionCallouts("<aside>A &amp; B</aside>")).toContain("> A & B");
    expect(notionTable(source.csvs.get("Directorio.csv")!)).toMatchObject({ block: { type: "table" } });
  });
});

const executable = [chromium.executablePath(), "/usr/bin/chromium", "/opt/google/chrome/chrome"].find(existsSync);

it.skipIf(!executable)("conserva títulos, listas, enlaces y adjuntos de una bóveda al pasar por BlockNote y ZIP", async () => {
  const fixture = String.raw`
    import { BlockNoteEditor } from "@blocknote/core";
    import { strToU8 } from "fflate";
    import { markdownSources, planMarkdown } from "/lib/markdown-io/import.ts";
    import { treeToZip } from "/lib/markdown-io/export.ts";
    import { parseFrontmatter } from "/lib/markdown-io/frontmatter.ts";
    import { readZip } from "/lib/markdown-io/zip.ts";
    window.roundTrip = async () => {
    const editor = BlockNoteEditor.create();
    const noteId = "00000000-0000-4000-8000-000000000001";
    const targetId = "00000000-0000-4000-8000-000000000002";
    const imgId = "00000000-0000-4000-8000-000000000003";
    const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
    const input = "---\ntitle: Informe\ntags: [EQUIPO]\n---\n# Título\n\n- Lista\n\n[[Enlace]] [[Enlace|alias]] [[Enlace#Sección]]\n\n![[foto.png]]";
    const source = markdownSources(new Map([["Carpeta/Informe.md", strToU8(input)], ["Otra/Enlace.md", strToU8("## Sección")], ["Otra/Uno.md", strToU8("Uno")], ["Otra/Dos.md", strToU8("Dos")], ["Carpeta/Tres.md", strToU8("Tres")], ["Carpeta/Cuatro.md", strToU8("Cuatro")], ["Carpeta/foto.png", png]]));
    const plan = planMarkdown(source, "obsidian", []);
    const first = plan.render("Carpeta/Informe.md", () => "/espacio/documentos/" + targetId, () => "/espacio/documentos/importar/adjuntos/" + imgId);
    const ids = new Map(plan.roots.map((node, i) => [node.key, "folder" + i]));
    const docs = plan.roots.flatMap((folder) => [{ id: ids.get(folder.key), parent_id: null, title: folder.title, tags: [], content: [] }, ...folder.children.map((node) => {
    const note = source.notes.get(node.source);
    return { id: node.title === "Informe" ? noteId : node.title === "Enlace" ? targetId : node.key, parent_id: ids.get(folder.key), title: node.title, tags: note.tags, content: editor.tryParseMarkdownToBlocks(node.title === "Informe" ? first.markdown : note.markdown) };
    })]);
    const result = await treeToZip(docs, editor, async () => ({ filename: "foto.png", bytes: png }));
    const entries = readZip(result.bytes);
    const exported = parseFrontmatter(new TextDecoder().decode(entries.get("Carpeta/Informe.md")));
    const imported = planMarkdown(markdownSources(entries), "obsidian", []);
    const final = imported.render("Carpeta/Informe.md", (path) => path === "Otra/Enlace.md" ? "/espacio/documentos/" + targetId : undefined, () => "/espacio/documentos/importar/adjuntos/" + imgId);
    return { exported, files: [...entries.keys()], final: final.markdown, unresolved: final.unresolved, roots: imported.roots.map((node) => [node.title, node.children.length]) };
    };
  `;
  const entry = process.cwd() + "/tests/l1-markdown-io-unit.test.ts";
  const bundle = await build({
    configFile: false,
    logLevel: "error",
    resolve: { alias: { "@": process.cwd() } },
    plugins: [{ name: "l1-entrada-de-prueba", load: (id) => id === entry ? fixture : undefined }],
    build: { write: false, lib: { entry, name: "L1", formats: ["iife"] } },
  });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!output || !("output" in output)) throw new Error("No se generó el JavaScript de prueba.");
  const chunk = output.output.find((item) => item.type === "chunk");
  if (!chunk) throw new Error("No se encontró el JavaScript de prueba.");

  const browser = await chromium.launch({ executablePath: executable });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ content: chunk.code });
    const result = await page.evaluate("window.roundTrip()") as {
      exported: ReturnType<typeof parseFrontmatter>; files: string[]; final: string; unresolved: string[]; roots: [string, number][];
    };
    expect(result.exported.title).toBe("Informe");
    expect(result.exported.tags).toEqual(["equipo"]);
    expect(result.exported.markdown).toContain("# Título");
    expect(result.exported.markdown).toMatch(/^[*-] Lista$/m);
    expect(result.exported.markdown).toContain("[alias](../Otra/Enlace.md)");
    expect(result.files.some((path) => path.startsWith("assets/") && path.endsWith("foto.png"))).toBe(true);
    expect(result.roots).toEqual([["Carpeta", 3], ["Otra", 3]]);
    expect(result.final).toContain("[alias](/espacio/documentos/00000000-0000-4000-8000-000000000002)");
    expect(result.final).toContain("![");
    expect(result.unresolved).toEqual([]);
  } finally {
    await browser.close();
  }
}, 30_000);
