import { describe, expect, it } from "vitest";
import { DELETED_TTL_MS, emptyScene, sanitizeScene, SCENE_MAX_BYTES, SceneError } from "@/lib/pizarra/scene";
import { activeSectionHref, NAV_SECTIONS } from "@/lib/nav";
import { isExpectedVersion, isWhiteboardId, whiteboardTitle } from "@/lib/pizarra/validation";

const now = Date.UTC(2026, 10, 28, 12);

function reason(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return error instanceof SceneError ? error.reason : "other";
  }
  return null;
}

describe("W1 · escena de la pizarra", () => {
  it("emptyScene tiene la forma que exige la base", () => {
    expect(emptyScene()).toEqual({ elements: [], appState: {}, files: {} });
  });

  it("conserva elementos, archivos y solo tres claves de appState", () => {
    const element = { id: "a", type: "rectangle", version: 3, updated: now };
    const files = { f1: { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AA==" } };
    const scene = sanitizeScene({
      type: "excalidraw",
      elements: [element],
      appState: {
        viewBackgroundColor: "#fff", gridSize: 20, theme: "dark",
        collaborators: new Map([["x", {}]]), zoom: { value: 2 }, selectedElementIds: { a: true }, openMenu: "canvas",
      },
      files,
      extra: "fuera",
    }, now);
    expect(scene).toEqual({ elements: [element], appState: { viewBackgroundColor: "#fff", gridSize: 20, theme: "dark" }, files });
  });

  it("elimina collaborators y valores ajenos o inválidos de appState", () => {
    const scene = sanitizeScene({ elements: [], appState: { collaborators: [], theme: "neon", gridSize: -1, viewBackgroundColor: 3 } }, now);
    expect(scene.appState).toEqual({});
    expect(scene.files).toEqual({});
  });

  it("descarta elementos borrados antiguos y conserva los recientes", () => {
    const live = { id: "vivo", isDeleted: false, updated: now - 10 * DELETED_TTL_MS };
    const recent = { id: "reciente", isDeleted: true, updated: now - 1000 };
    const old = { id: "viejo", isDeleted: true, updated: now - DELETED_TTL_MS - 1 };
    const undated = { id: "sin-fecha", isDeleted: true };
    expect(sanitizeScene({ elements: [live, recent, old, undated] }, now).elements.map((e) => e.id)).toEqual(["vivo", "reciente"]);
  });

  it("acepta el JSON como texto y rechaza JSON mal formado", () => {
    expect(sanitizeScene('{"elements":[],"appState":{},"files":{}}', now)).toEqual(emptyScene());
    expect(reason(() => sanitizeScene("{elements: [", now))).toBe("invalid");
  });

  it("rechaza formas inválidas", () => {
    for (const raw of [null, [], "[]", 3, {}, { elements: {} }, { elements: [1] }, { elements: [], files: [] }]) {
      expect(reason(() => sanitizeScene(raw, now))).toBe("invalid");
    }
  });

  it("rechaza escenas de más de 5 MB y acepta las que caben", () => {
    const big = { elements: [{ id: "x", text: "a".repeat(SCENE_MAX_BYTES) }] };
    expect(reason(() => sanitizeScene(big, now))).toBe("too_large");
    expect(reason(() => sanitizeScene(JSON.stringify(big), now))).toBe("too_large");
    expect(reason(() => sanitizeScene("x".repeat(SCENE_MAX_BYTES * 2 + 1), now))).toBe("too_large");
    const fits = { elements: [{ id: "x", text: "a".repeat(SCENE_MAX_BYTES - 200) }] };
    expect(sanitizeScene(fits, now).elements).toHaveLength(1);
  });

  it("los borrados antiguos no cuentan para el límite", () => {
    const heavy = { id: "viejo", isDeleted: true, updated: 0, text: "a".repeat(SCENE_MAX_BYTES) };
    expect(sanitizeScene({ elements: [heavy] }, now).elements).toEqual([]);
  });
});

describe("W1 · validación y navegación", () => {
  it("valida título, id y versión", () => {
    expect(whiteboardTitle("  Ideas  ")).toBe("Ideas");
    expect(whiteboardTitle("")).toBeNull();
    expect(whiteboardTitle("a".repeat(161))).toBeNull();
    expect(whiteboardTitle("a".repeat(160))).toHaveLength(160);
    expect(whiteboardTitle(3)).toBeNull();
    expect(isWhiteboardId("00000000-0000-0000-0000-0000000000b1")).toBe(true);
    expect(isWhiteboardId("nope")).toBe(false);
    expect(isExpectedVersion(1)).toBe(true);
    expect(isExpectedVersion(0)).toBe(false);
    expect(isExpectedVersion(1.5)).toBe(false);
  });

  it("Pizarra está lista en la barra lateral, después del Editor (orden de O7)", () => {
    const hrefs = NAV_SECTIONS.map((section) => section.href);
    expect(hrefs.indexOf("/espacio/pizarra")).toBe(hrefs.indexOf("/espacio/editor") + 1);
    expect(NAV_SECTIONS.find((section) => section.href === "/espacio/pizarra")?.ready).toBe(true);
    expect(activeSectionHref("/espacio/pizarra/00000000-0000-0000-0000-0000000000b1")).toBe("/espacio/pizarra");
  });
});
