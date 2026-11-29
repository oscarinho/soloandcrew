import { describe, expect, it } from "vitest";
import { documentSchema } from "@/lib/documentos/schema";
import { normalizeDocumentSearch } from "@/lib/documentos/search";
import { documentTemplates, isDocumentTemplate } from "@/lib/documentos/templates";
import { buildDocumentTree, documentTrail } from "@/lib/documentos/tree";
import { documentTags, validDocumentContent, validDocumentTitle } from "@/lib/documentos/validation";

const rows = [
  { id: "c", parent_id: "a", position: 2000 },
  { id: "x", parent_id: "c", position: 1000 },
  { id: "a", parent_id: null, position: 2000 },
  { id: "b", parent_id: "a", position: 1000 },
  { id: "y", parent_id: "oculto", position: 500 },
  { id: "z", parent_id: null, position: 1000 },
];

describe("árbol de documentos", () => {
  it("ordena raíces e hijos y muestra un documento asignado aunque su padre no sea visible", () => {
    const tree = buildDocumentTree(rows);
    expect(tree.map(({ id }) => id)).toEqual(["y", "z", "a"]);
    expect(tree[2].children.map(({ id }) => id)).toEqual(["b", "c"]);
    expect(tree[2].children[1].children.map(({ id }) => id)).toEqual(["x"]);
    expect(rows[0].id).toBe("c");
  });

  it("devuelve la ruta de ancestros visibles", () => {
    expect(documentTrail(rows, "x").map(({ id }) => id)).toEqual(["a", "c", "x"]);
    expect(documentTrail(rows, "y").map(({ id }) => id)).toEqual(["y"]);
    expect(documentTrail(rows, "ninguno")).toEqual([]);
  });
});

describe("búsqueda y plantillas", () => {
  it("combina acentos, conserva las frases con comillas y normaliza el vacío", () => {
    expect(normalizeDocumentSearch('   «A\u0301rbol  azul»\t OR\n montaña  ')).toBe('"Árbol azul" OR montaña');
    expect(normalizeDocumentSearch(' "frase exacta"  -otras ')).toBe('"frase exacta" -otras');
    expect(normalizeDocumentSearch("\n \t\u0000")).toBe("");
    expect(normalizeDocumentSearch("a".repeat(300))).toHaveLength(250);
  });

  it("las tres plantillas tienen bloques admitidos y un título", () => {
    expect(Object.keys(documentTemplates)).toEqual(["reunion", "oferta", "caso"]);
    for (const [key, template] of Object.entries(documentTemplates)) {
      expect(isDocumentTemplate(key)).toBe(true);
      expect(template.title).toBeTruthy();
      expect(Array.isArray(template.blocks) && template.blocks.length > 0).toBe(true);
      for (const block of template.blocks) {
        expect(Object.hasOwn(documentSchema.blockSpecs, block.type)).toBe(true);
        expect(typeof block.content).toBe("string");
      }
    }
    expect(isDocumentTemplate("constructor")).toBe(false);
  });

  it("mantiene los bloques de escritura y excluye imágenes, videos, audios y archivos", () => {
    expect(Object.keys(documentSchema.blockSpecs).sort()).toEqual([
      "bulletListItem", "checkListItem", "codeBlock", "divider", "heading", "numberedListItem", "paragraph", "quote", "table", "toggleListItem",
    ]);
  });
});

describe("validación de documentos", () => {
  it("admite un título vacío y acota las etiquetas y el contenido serializado", () => {
    expect(validDocumentTitle("")).toBe(true);
    expect(validDocumentTitle("ñ".repeat(200))).toBe(true);
    expect(validDocumentTitle("a".repeat(201))).toBe(false);
    expect(documentTags("Prueba, PRUEBA, Diseño")).toEqual(["prueba", "diseño"]);
    expect(documentTags("a".repeat(41))).toBeNull();
    expect(validDocumentContent([])).toBe(true);
    expect(validDocumentContent({ type: "paragraph" })).toBe(false);
    expect(validDocumentContent([{ content: "ñ".repeat(1048576) }])).toBe(false);
  });
});
