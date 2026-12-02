// U-UX — Aprobaciones visible con contador accesible.
import { describe, expect, it } from "vitest";
import { activeSectionHref, APPROVALS_HREF, NAV_GROUPS, NAV_SECTIONS, pendingBadgeLabel, pendingCount, pendingLinkLabel, sectionsInGroup } from "@/lib/nav";

describe("U3 · navegación agrupada", () => {
  it("presenta todos los grupos y secciones en el orden acordado", () => {
    expect(NAV_GROUPS.map(({ id, title, sections }) => [id, title, sections.map(({ label }) => label)])).toEqual([
      ["principal", undefined, ["Hoy", "Aprobaciones"]],
      ["trabajo", "Trabajo", ["Tareas", "Calendario", "Tableros", "Personas"]],
      ["crear", "Crear", ["Contenido", "Editor", "Pizarra", "Generación", "Biblioteca"]],
      ["conocimiento", "Conocimiento", ["Documentos", "Páginas"]],
      ["marca", "Marca", ["Marca", "Identidad"]],
      ["pie", undefined, ["Ajustes"]],
    ]);
    expect(sectionsInGroup("principal").find((section) => section.href === APPROVALS_HREF)).toBeDefined();
  });

  it("cada ruta está en exactamente un grupo y la lista plana conserva las mismas secciones", () => {
    const grouped = NAV_GROUPS.flatMap(({ id, sections }) => sections.map((section) => {
      expect(section.group).toBe(id);
      return section;
    }));
    expect(grouped).toEqual(NAV_SECTIONS);
    expect(new Set(grouped.map(({ href }) => href)).size).toBe(grouped.length);
  });

  it("marca exactamente cuatro secciones para las pestañas y prioriza la ruta más específica", () => {
    expect(NAV_SECTIONS.filter(({ mobileTab }) => mobileTab).map(({ label }) => label))
      .toEqual(["Hoy", "Tareas", "Calendario", "Contenido"]);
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
