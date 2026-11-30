import { describe, expect, it } from "vitest";
import { cardTaskBadge, effectiveDue } from "@/lib/tableros/task-link";

describe("Z2 · estado y fecha de la tarjeta", () => {
  it.each([
    ["pendiente", "Pendiente", "neutral"],
    ["en_curso", "En curso", "info"],
    ["hecho", "Hecha", "success"],
  ] as const)("muestra el estado %s", (status, label, tone) => {
    expect(cardTaskBadge({ status })).toEqual({ label, tone });
  });

  it("muestra un chip genérico si RLS oculta la tarea", () => {
    expect(cardTaskBadge(null)).toEqual({ label: "Tarea enlazada", tone: "neutral" });
  });

  it("usa la fecha de la tarjeta sin enlace", () => {
    expect(effectiveDue({ task_id: null, due_on: "2026-11-30" }, null)).toBe("2026-11-30");
  });

  it("usa la fecha de la tarea enlazada incluso si está vacía u oculta", () => {
    const card = { task_id: "tarea", due_on: "2026-11-30" };
    expect(effectiveDue(card, { due_on: "2026-12-01" })).toBe("2026-12-01");
    expect(effectiveDue(card, { due_on: null })).toBeNull();
    expect(effectiveDue(card, null)).toBeNull();
  });
});
