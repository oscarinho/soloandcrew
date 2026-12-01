// U-UX — Aprobaciones visible con contador accesible.
import { describe, expect, it } from "vitest";
import { APPROVALS_HREF, NAV_SECTIONS, pendingCount, pendingLinkLabel, sectionsInGroup } from "@/lib/nav";

describe("U-UX · agrupado del nav", () => {
  it("Aprobaciones es principal, justo después de Calendario", () => {
    const principal = sectionsInGroup("principal").map((s) => s.label);
    expect(principal).toEqual(["Hoy", "Contenido", "Personas", "Tareas", "Calendario", "Aprobaciones"]);
    expect(NAV_SECTIONS.find((s) => s.href === APPROVALS_HREF)?.group).toBe("principal");
  });

  it("«Más» ya no incluye Aprobaciones y el pie es Ajustes", () => {
    expect(sectionsInGroup("mas").map((s) => s.label)).not.toContain("Aprobaciones");
    expect(sectionsInGroup("pie").map((s) => s.label)).toEqual(["Ajustes"]);
  });

  it("cada sección está en exactamente un grupo", () => {
    const total = (["principal", "mas", "pie"] as const).reduce((n, g) => n + sectionsInGroup(g).length, 0);
    expect(total).toBe(NAV_SECTIONS.length);
  });
});

describe("U-UX · contador de pendientes", () => {
  it("solo acepta enteros positivos", () => {
    expect(pendingCount(3)).toBe(3);
    expect(pendingCount(0)).toBe(0);
    expect(pendingCount(null)).toBe(0);
    expect(pendingCount(undefined)).toBe(0);
    expect(pendingCount(-2)).toBe(0);
    expect(pendingCount(1.5)).toBe(0);
  });

  it("arma el nombre accesible del enlace", () => {
    expect(pendingLinkLabel("Aprobaciones", 3)).toBe("Aprobaciones, 3 pendientes");
    expect(pendingLinkLabel("Aprobaciones", 1)).toBe("Aprobaciones, 1 pendiente");
    expect(pendingLinkLabel("Aprobaciones", 0)).toBe("Aprobaciones");
  });
});
