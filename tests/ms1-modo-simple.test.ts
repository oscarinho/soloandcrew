import { describe, expect, it } from "vitest";
import { proposalTitle, todayProposalType } from "@/lib/hoy/proposals";
import { pickFollowUps, pickImportant } from "@/lib/hoy/tasks";
import { activeSectionHref, MENU_SECTIONS, NAV_SECTIONS, TOOL_SECTIONS } from "@/lib/nav";

const today = "2026-12-04";
type Task = {
  id: string; status: string; due_on: string | null; created_at: string;
  value_tag: string | null; contact_id: string | null; opportunity_id: string | null;
};
function task(id: string, due_on: string | null, rest: Partial<Task> = {}): Task {
  return { id, due_on, created_at: "2026-11-30T12:00:00Z", status: "pendiente", value_tag: null,
    contact_id: null, opportunity_id: null, ...rest };
}

describe("MS1 · modo simple", () => {
  it("deja cinco entradas activas en móvil y mantiene las demás rutas", () => {
    expect(MENU_SECTIONS.map(({ label }) => label)).toEqual(["Hoy", "Aprobaciones", "Tareas", "Personas", "Contenido"]);
    expect(NAV_SECTIONS.filter(({ mobileTab }) => mobileTab)).toEqual(MENU_SECTIONS);
    expect(TOOL_SECTIONS.map(({ label }) => label)).toEqual([
      "Calendario", "Tableros", "Editor", "Pizarra", "Generación", "Biblioteca", "Documentos", "Páginas", "Marca", "Identidad",
    ]);
    expect(NAV_SECTIONS).toHaveLength(16);
    expect(new Set(NAV_SECTIONS.map(({ href }) => href)).size).toBe(16);
    expect(activeSectionHref("/espacio/calendario")).toBe("/espacio/calendario");
    expect(activeSectionHref("/espacio/marca/versiones")).toBe("/espacio/marca");
    expect(activeSectionHref("/espacio/ajustes/equipo")).toBe("/espacio/ajustes");
  });

  it("elige hasta tres tareas, con vencidas primero y vende dentro de cada grupo", () => {
    const candidates = [
      task("hoy-vende", today, { value_tag: "vende" }),
      task("futura", "2026-12-05", { value_tag: "vende" }),
      task("vencida", "2026-12-01"),
      task("hecha", "2026-12-01", { status: "hecho", value_tag: "vende" }),
      task("vencida-vende", "2026-12-03", { value_tag: "vende" }),
      task("ya-en-seguimientos", "2026-11-29", { value_tag: "vende", contact_id: "contacto" }),
      task("hoy", today),
      task("sin-fecha", null),
    ];
    expect(pickImportant(candidates, today, 3, new Set(["ya-en-seguimientos"])).map(({ id }) => id))
      .toEqual(["vencida-vende", "vencida", "hoy-vende"]);
  });

  it("desempata por creación y después por id, independientemente del orden inicial", () => {
    const records = [task("c", today), task("b", today), task("a", today, { created_at: "2026-12-02T12:00:00Z" })];
    expect(pickImportant(records, today).map(({ id }) => id)).toEqual(["b", "c", "a"]);
  });

  it("selecciona solo seguimientos, con fechas más cercanas al vencimiento primero y sin fecha al final", () => {
    const records = [
      task("sin-fecha", null, { contact_id: "contacto" }),
      task("futura", "2026-12-10", { opportunity_id: "oportunidad" }),
      task("sin-enlace", "2026-12-01"),
      task("hecha", "2026-11-19", { status: "hecho", contact_id: "contacto" }),
      task("vencida", "2026-12-02", { contact_id: "contacto" }),
      task("hoy", today, { opportunity_id: "oportunidad" }),
    ];
    expect(pickFollowUps(records).map(({ id }) => id)).toEqual(["vencida", "hoy", "futura"]);
    expect(pickFollowUps(records, 4).at(-1)?.id).toBe("sin-fecha");
  });

  it("lee el nombre de la propuesta o usa un rótulo legible", () => {
    expect(proposalTitle({ after: { title: "  Preparar reunión  " } })).toBe("Preparar reunión");
    expect(proposalTitle({ nombre: "Borrador" })).toBe("Borrador");
    expect(proposalTitle({ before: { title: "Antes" }, after: { title: null } })).toBe("Antes");
    expect(proposalTitle({ after: { precio_hora: 45 } })).toBe("Propuesta");
    expect(todayProposalType("task.create")).toBe("Tarea");
  });
});
