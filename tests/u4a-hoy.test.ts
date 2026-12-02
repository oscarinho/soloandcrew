import { describe, expect, it } from "vitest";
import { approvalNotice } from "@/lib/hoy/presentation";

describe("U4a · franja de aprobaciones en Hoy", () => {
  it("oculta la franja cuando no hay pendientes", () => {
    expect(approvalNotice(0)).toBeNull();
  });

  it("muestra el mensaje en singular para un pendiente", () => {
    expect(approvalNotice(1)).toBe("1 cosa espera tu aprobación");
  });

  it("muestra el conteo completo en plural", () => {
    expect(approvalNotice(12)).toBe("12 cosas esperan tu aprobación");
  });
});
