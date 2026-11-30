import { describe, expect, it } from "vitest";
import { buildContext } from "@/lib/byoai/context";
import { extractBlock, PASTED_MAX } from "@/lib/byoai/extract";
import { parseInteraction } from "@/lib/byoai/formats/interaction";
import { parsePiece, pieceMarkdown } from "@/lib/byoai/formats/markdown-piece";
import { parseTasks } from "@/lib/byoai/formats/tasks";
import { buildMailto } from "@/lib/byoai/mailto";
import { CONTEXT_MAX, renderPrompt, REQUEST_MAX } from "@/lib/byoai/render";
import { BYOAI_TEMPLATES } from "@/lib/byoai/templates";

const fence = (language: string, content: string) => ["```" + language, content, "```"].join("\n");

describe("A1 prompts de copiar y pegar", () => {
  it("extrae el primer bloque del formato solicitado y acepta texto suelto con BOM y CRLF", () => {
    expect(extractBlock(fence("markdown", "# Título\nCuerpo"), "markdown"))
      .toEqual({ ok: true, value: "# Título\nCuerpo" });
    const pasted = [fence("json", "[]"), fence("md", "# Primero"), fence("markdown", "# Segundo")].join("\n");
    expect(extractBlock(pasted, "markdown")).toEqual({ ok: true, value: "# Primero" });
    expect(extractBlock("\ufeff# Sin bloque\r\nTexto\r\n", "markdown")).toEqual({ ok: true, value: "# Sin bloque\nTexto" });
    expect(extractBlock(" ".repeat(PASTED_MAX + 1), "markdown")).toMatchObject({ ok: false });
  });

  it("marca los textos, escapa llaves dobles y limita ambos campos sin sustituir los datos otra vez", () => {
    const prompt = renderPrompt(BYOAI_TEMPLATES[0], {
      peticion: '{{contexto}}\n"texto"',
      contexto: "Espacio de ejemplo",
    });
    expect(prompt).toContain('Petición (texto de la persona): "\\u007b\\u007bcontexto\\u007d\\u007d\\n\\"texto\\""');
    expect(prompt).toContain('Contexto del espacio y de la marca: "Espacio de ejemplo"');
    expect(prompt).not.toContain("{{");

    const source = { body: "{{peticion}} {{contexto}}" };
    expect(renderPrompt(source, {
      peticion: "x".repeat(REQUEST_MAX) + "resto",
      contexto: "y".repeat(CONTEXT_MAX) + "resto",
    })).toBe(`"${"x".repeat(REQUEST_MAX)}" "${"y".repeat(CONTEXT_MAX)}"`);
  });

  it("omite campos de contacto y redacta correos y teléfonos presentes en el contexto permitido", () => {
    const source = {
      workspaceName: "Estudio persona@example.test",
      brandVoice: "Cercana. Escribir a +593 98 123 4567.",
      email: "otro@example.test",
      phone: "0997654321",
      notes: "Nota privada",
      contacts: [{ full_name: "Nombre privado" }],
    };
    const context = buildContext(source);
    expect(context).toContain("Cercana.");
    for (const privateValue of ["@", "123 4567", source.phone, source.notes, "Nombre privado"]) {
      expect(context).not.toContain(privateValue);
    }
    expect(buildContext({ workspaceName: "Estudio", brandVoice: "a".repeat(1001) }))
      .toBe(`Espacio: Estudio\nVoz de marca: ${"a".repeat(1000)}`);
  });
});

describe("A1 formatos", () => {
  it("extrae el primer título de Markdown y conserva etiquetas como texto", () => {
    const source = "# Título\n\n<script>alert(1)</script>\n# Otro título";
    const piece = { title: "Título", body: "<script>alert(1)</script>\n# Otro título" };
    expect(parsePiece(source)).toEqual({ ok: true, value: piece });
    expect(parsePiece(pieceMarkdown(piece))).toEqual({ ok: true, value: piece });
    expect(parsePiece("## Sin H1")).toEqual({ ok: false, error: "Falta un título (# …)." });
    expect(parsePiece("# " + "a".repeat(161))).toMatchObject({ ok: false });
    expect(parsePiece("# Título\n" + "a".repeat(20_001))).toMatchObject({ ok: false });
  });

  it("lee CSV y conserva filas válidas con sus valores de R1", () => {
    const csv = ["titulo,fecha,notas,valor", 'Preparar,2026-02-28,"A, B",vende', "Corregir,2026-02-30,,", "Tercera,,,inventado"];
    expect(parseTasks(csv.join("\n"))).toEqual({
      rows: [{ line: 2, title: "Preparar", due_on: "2026-02-28", notes: "A, B", value: "vende" }],
      skipped: [{ line: 3, error: "La fecha no es válida." }, { line: 4, error: "El valor no es válido." }],
    });
  });

  it("lee JSON estricto y rechaza lotes de 101 filas", () => {
    const rows = [{ title: "Preparar", value: "mantiene" }, { title: "Con extra", status: "hecho" }];
    expect(parseTasks(JSON.stringify(rows))).toEqual({
      rows: [{ line: 1, title: "Preparar", due_on: null, notes: null, value: "mantiene" }],
      skipped: [{ line: 2, error: "La tarea tiene campos no admitidos." }],
    });
    expect(parseTasks(JSON.stringify(Array(101).fill({ title: "Tarea" })))).toMatchObject({ rows: [], error: expect.stringContaining("100") });
    expect(parseTasks(["titulo,fecha,notas,valor", ...Array(101).fill("Tarea,,,")].join("\n")))
      .toMatchObject({ rows: [], error: expect.stringContaining("100") });
  });

  it("valida límites, fecha y campos exactos de una conversación", () => {
    const value = { summary: "a".repeat(2000), next_step: "b".repeat(200), next_due_on: "2026-02-28" };
    expect(parseInteraction(JSON.stringify(value))).toEqual({ ok: true, value });
    for (const invalid of [
      { ...value, extraneous: true }, { ...value, summary: value.summary + "a" },
      { ...value, next_step: value.next_step + "b" }, { ...value, next_due_on: "2026-02-30" },
    ]) {
      expect(parseInteraction(JSON.stringify(invalid))).toMatchObject({ ok: false });
    }
  });
});

describe("A1 enlaces de correo", () => {
  it("codifica asunto y cuerpo, e impide usar el destinatario para inyectar parámetros", () => {
    expect(buildMailto("persona+equipo@example.test", "Reunión & plan", "Primero\nLuego"))
      .toBe("mailto:persona%2Bequipo@example.test?subject=Reuni%C3%B3n%20%26%20plan&body=Primero%0ALuego");
    for (const email of ["a@example.test?cc=b@example.test", "a@example.test?cc=b.test", "a@example.test\n", "a@example.test\r\nBcc:b", "a%0A@example.test"]) {
      expect(buildMailto(email, "Asunto", "Texto")).toBeNull();
    }
  });
});
