// U-UX — Aprobaciones visible con contador accesible.
import { describe, expect, it } from "vitest";
import { activeSectionHref, APPROVALS_HREF, MENU_SECTIONS, NAV_SECTIONS, TOOL_SECTIONS, pendingBadgeLabel, pendingCount, pendingLinkLabel } from "@/lib/nav";

describe("MS1 · navegación", () => {
  it("presenta los cinco enlaces visibles en el orden acordado", () => {
    expect(MENU_SECTIONS.map(({ label }) => label)).toEqual(["Hoy", "Aprobaciones", "Tareas", "Personas", "Contenido"]);
    expect(MENU_SECTIONS[1]?.href).toBe(APPROVALS_HREF);
  });

  it("conserva todas las rutas sin repetir", () => {
    expect(NAV_SECTIONS.slice(0, -1)).toEqual([...MENU_SECTIONS, ...TOOL_SECTIONS]);
    expect(NAV_SECTIONS.at(-1)?.href).toBe("/espacio/ajustes");
    expect(new Set(NAV_SECTIONS.map(({ href }) => href)).size).toBe(16);
  });

  it("marca las cinco pestañas y prioriza la ruta más específica", () => {
    expect(NAV_SECTIONS.filter(({ mobileTab }) => mobileTab)).toEqual(MENU_SECTIONS);
    expect(activeSectionHref("/espacio/ajustes/equipo")).toBe("/espacio/ajustes");
    expect(activeSectionHref("/aprobaciones")).toBe(APPROVALS_HREF);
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

  it("recorta la insignia por encima de 9 y omite el cero", () => {
    expect(pendingBadgeLabel(0)).toBeNull();
    expect(pendingBadgeLabel(1)).toBe("1");
    expect(pendingBadgeLabel(9)).toBe("9");
    expect(pendingBadgeLabel(10)).toBe("9+");
    expect(pendingBadgeLabel(42)).toBe("9+");
    expect(pendingLinkLabel("Aprobaciones", 42)).toBe("Aprobaciones, 42 pendientes");
  });

  it("arma el nombre accesible del enlace", () => {
    expect(pendingLinkLabel("Aprobaciones", 3)).toBe("Aprobaciones, 3 pendientes");
    expect(pendingLinkLabel("Aprobaciones", 1)).toBe("Aprobaciones, 1 pendiente");
    expect(pendingLinkLabel("Aprobaciones", 0)).toBe("Aprobaciones");
  });
});
