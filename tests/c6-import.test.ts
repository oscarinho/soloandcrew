import { describe, expect, it } from "vitest";
import { parseContentImport } from "@/lib/content/import";
import { assembleBody, TECHNICAL_TEMPLATE } from "@/lib/content/technical-template";
import { BODY_MAX, charCount } from "@/lib/content/validation";

const article = { brand: "marca-a", channel: "otro", title: "Artículo", body: "Un artículo técnico." };
const template = {
  problema: "Problema del equipo",
  que_hace_claude: "Asiste al equipo",
  decision_integracion: "Revisión manual",
  riesgos_gobierno: "Permisos acotados",
  encargo: "Preparar un borrador",
  cta: "Leer el artículo",
};
const batch = (pieces: unknown[]) => JSON.stringify({ version: 1, pieces });

describe("C6 formato JSON de contenido", () => {
  it("acepta un artículo y un recorte de LinkedIn de 3000 puntos de código", () => {
    const excerpt = { ...article, title: "Recorte", brand: "marca-b", channel: "linkedin",
      body: "💡".repeat(3000), planned_for: "2026-11-30" };
    const result = parseContentImport(batch([article, excerpt]));
    expect(result.skipped).toEqual([]);
    expect(result.rows).toMatchObject([
      { brand: "marca-a", channel: "otro" },
      { brand: "marca-b", channel: "linkedin", timezone: "America/Guayaquil", planned_for: "2026-11-30T14:00:00.000Z" },
    ]);
    expect(charCount(result.rows[1].body)).toBe(3000);
  });

  it("envuelve un objeto de pieza suelto", () => {
    expect(parseContentImport(JSON.stringify(article))).toMatchObject({ rows: [article], skipped: [] });
  });

  it("omite cada pieza inválida y conserva las demás", () => {
    const invalid = [
      { status: "aprobado" }, { status: "publicado" }, { channel: "inventado" }, { title: "" },
      { channel: "linkedin", body: "💡".repeat(3001) }, { planned_for: "2026-02-30" },
      { inventado: true }, { id: "00000000-0000-0000-0000-000000000001" },
      { company_id: "empresa" }, { opportunity_id: "oportunidad" }, { published_url: "https://example.test" },
      { timezone: "Continente/Inexistente" }, { timezone: "+05:00" }, { body: "x".repeat(BODY_MAX + 1) },
      { body: "\0" }, { body: "\ud800" },
      { body: "" }, { body: "", template: { ...template, problema: "x".repeat(BODY_MAX) } },
    ];
    const result = parseContentImport(batch([article, ...invalid.map((change) => ({ ...article, ...change }))]));
    expect(result.rows).toMatchObject([article]);
    expect(result.skipped.map(({ index }) => index)).toEqual(invalid.map((_, i) => i + 1));
    expect(result.skipped.every(({ error }) => error.length > 0)).toBe(true);
  });

  it("arma el cuerpo de la plantilla en el orden previsto", () => {
    const { rows, skipped } = parseContentImport(batch([{ ...article, body: "", template }]));
    expect(skipped).toEqual([]);
    expect(rows[0].body).toBe(assembleBody(template));
    expect(rows[0].body.split("\n").filter((line) => line.startsWith("## ")))
      .toEqual(TECHNICAL_TEMPLATE.sections.map(({ label }) => `## ${label}`));
    expect(charCount(rows[0].body)).toBeLessThanOrEqual(BODY_MAX);
  });

  it("ignora notas, errores y visuales del lote y de la pieza", () => {
    const ignored = { _notas: "notas", _error: "error", visual: { tipo: "imagen" } };
    const { rows, skipped } = parseContentImport(JSON.stringify({
      version: 1, pieces: [{ ...article, ...ignored }], ...ignored,
    }));
    expect(skipped).toEqual([]);
    expect(rows).toEqual([{ ...article, index: 0, status: "idea", timezone: "America/Guayaquil", planned_for: null }]);
  });

  it("rechaza raíces inválidas y lotes fuera del tamaño admitido", () => {
    for (const invalid of ["{", "null", "[]", '{"version":2,"pieces":[]}', batch([]), batch(Array(21).fill(article))]) {
      expect(() => parseContentImport(invalid)).toThrow();
    }
  });
});
