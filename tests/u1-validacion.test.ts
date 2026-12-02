// U1 — Validación de perfil y navegación (funciones puras).
import { describe, expect, it } from "vitest";
import { activeSectionHref, NAV_SECTIONS } from "@/lib/nav";
import {
  defaultDisplayName,
  parseUuid,
  validateDisplayName,
  validateTimezone,
  validateWorkspaceName,
} from "@/lib/profile";

describe("validateDisplayName", () => {
  it("rechaza vacío, solo espacios y no-string", () => {
    expect(validateDisplayName("").ok).toBe(false);
    expect(validateDisplayName("   ").ok).toBe(false);
    expect(validateDisplayName(null).ok).toBe(false);
  });
  it("recorta espacios", () => {
    expect(validateDisplayName("  Ana  ")).toEqual({ ok: true, value: "Ana" });
  });
  it("acepta 80 caracteres y rechaza más de 80", () => {
    expect(validateDisplayName("a".repeat(80)).ok).toBe(true);
    expect(validateDisplayName(` ${"a".repeat(80)} `).ok).toBe(true);
    expect(validateDisplayName("a".repeat(81)).ok).toBe(false);
  });
});

describe("validateWorkspaceName", () => {
  it("exige texto y limita a 120", () => {
    expect(validateWorkspaceName(" ").ok).toBe(false);
    expect(validateWorkspaceName("Mi taller")).toEqual({ ok: true, value: "Mi taller" });
    expect(validateWorkspaceName("a".repeat(121)).ok).toBe(false);
  });
});

describe("validateTimezone", () => {
  it("acepta zonas IANA conocidas", () => {
    expect(validateTimezone("America/Guayaquil")).toEqual({ ok: true, value: "America/Guayaquil" });
    expect(validateTimezone("Europe/Madrid").ok).toBe(true);
    expect(validateTimezone("UTC").ok).toBe(true);
  });
  it("rechaza vacías o inventadas", () => {
    expect(validateTimezone("").ok).toBe(false);
    expect(validateTimezone(undefined).ok).toBe(false);
    expect(validateTimezone("Marte/Olympus").ok).toBe(false);
    expect(validateTimezone("'; drop table profile; --").ok).toBe(false);
  });
});

describe("defaultDisplayName", () => {
  it("usa full_name, si no la parte local del correo", () => {
    expect(defaultDisplayName({ email: "ana@x.test", user_metadata: { full_name: " Ana Pérez " } })).toBe("Ana Pérez");
    expect(defaultDisplayName({ email: "ana@x.test", user_metadata: {} })).toBe("ana");
    expect(defaultDisplayName({ email: null, user_metadata: null })).toBe("Sin nombre");
  });
  it("nunca pasa de 80 caracteres", () => {
    expect(defaultDisplayName({ user_metadata: { full_name: "b".repeat(200) } })).toHaveLength(80);
  });
});

describe("parseUuid", () => {
  it("valida uuid", () => {
    expect(parseUuid("00000000-0000-0000-0000-0000000000B1")).toBe("00000000-0000-0000-0000-0000000000b1");
    expect(parseUuid("nope")).toBeNull();
    expect(parseUuid(42)).toBeNull();
  });
});

describe("lib/nav", () => {
  it("no repite rutas ni etiquetas", () => {
    const hrefs = NAV_SECTIONS.map((s) => s.href);
    const labels = NAV_SECTIONS.map((s) => s.label);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(new Set(labels).size).toBe(labels.length);
  });
  it("incluye las secciones de la spec en orden", () => {
    expect(NAV_SECTIONS.map((s) => s.label)).toEqual([
      "Hoy",
      "Aprobaciones",
      "Tareas",
      "Calendario",
      "Tableros",
      "Personas",
      "Contenido",
      "Editor",
      "Pizarra",
      "Generación",
      "Biblioteca",
      "Documentos",
      "Páginas",
      "Marca",
      "Identidad",
      "Ajustes",
    ]);
  });
  it("marca la sección más específica", () => {
    expect(activeSectionHref("/espacio")).toBe("/espacio");
    expect(activeSectionHref("/espacio/ajustes")).toBe("/espacio/ajustes");
    expect(activeSectionHref("/espacio/tareas/123")).toBe("/espacio/tareas");
    expect(activeSectionHref("/espaciox")).toBeNull();
  });
});
