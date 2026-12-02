import { describe, expect, it } from "vitest";
import { groupTasksByStatus, taskIsOverdue } from "@/lib/tasks/presentation";

describe("U4b · columnas de Tareas", () => {
  it("incluye las tres columnas con cero tareas", () => {
    expect(groupTasksByStatus([])).toEqual({ pendiente: [], en_curso: [], hecho: [] });
  });

  it("pone una tarea en su columna", () => {
    const task = { id: "única", status: "en_curso" } as const;
    expect(groupTasksByStatus([task])).toEqual({ pendiente: [], en_curso: [task], hecho: [] });
  });

  it("mantiene el orden de las tareas filtradas y las asigna una sola vez", () => {
    const tasks = [
      { id: "una", status: "hecho" },
      { id: "dos", status: "pendiente" },
      { id: "tres", status: "en_curso" },
      { id: "cuatro", status: "pendiente" },
    ] as const;
    expect(groupTasksByStatus(tasks)).toEqual({
      pendiente: [tasks[1], tasks[3]], en_curso: [tasks[2]], hecho: [tasks[0]],
    });
  });
});

describe("U4b · vencimiento", () => {
  const today = "2026-12-02";

  it("marca como vencida solo una tarea abierta con fecha anterior a hoy", () => {
    expect(taskIsOverdue({ status: "pendiente", due_on: "2026-12-01" }, today)).toBe(true);
    expect(taskIsOverdue({ status: "en_curso", due_on: "2026-12-01" }, today)).toBe(true);
    expect(taskIsOverdue({ status: "hecho", due_on: "2026-12-01" }, today)).toBe(false);
    expect(taskIsOverdue({ status: "pendiente", due_on: today }, today)).toBe(false);
    expect(taskIsOverdue({ status: "pendiente", due_on: "2026-12-03" }, today)).toBe(false);
    expect(taskIsOverdue({ status: "pendiente", due_on: null }, today)).toBe(false);
  });
});
