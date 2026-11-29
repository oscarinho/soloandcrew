import { describe, expect, it } from "vitest";
import { designAssetPath, validateDesignAsset } from "@/lib/editor/assets";
import { normalizeHex, PALETTE } from "@/lib/editor/colors";
import { exportFileName, exportOptions, JPG_QUALITY } from "@/lib/editor/export";
import { DEFAULT_FONT, FONTS, isFont } from "@/lib/editor/fonts";
import { isMissingTable } from "@/lib/editor/import";
import { isPreset, MAX_DESIGN_SIZE, PRESETS, resolveSize } from "@/lib/editor/presets";
import {
  cleanName, DocumentError, emptyDocument, isUuid, MAX_DATA_URL_BYTES, MAX_DOCUMENT_BYTES, sanitizeDocument,
} from "@/lib/editor/schema";

const base = { version: 1, width: 1080, height: 1080, background: "#ffffff" };
const text = {
  id: "t1", type: "text", x: 10, y: 20, width: 300, height: 80, rotation: 15, text: "Hola",
  fontFamily: "Georgia", fontSize: 40, fontWeight: "bold", fill: "#112233", align: "center",
};

function reason(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return error instanceof DocumentError ? error.reason : "other";
  }
  return null;
}

describe("lib/editor/presets", () => {
  it("define los tres tamaños fijos", () => {
    expect(resolveSize("linkedin_post")).toEqual({ width: 1080, height: 1080 });
    expect(resolveSize("story")).toEqual({ width: 1080, height: 1920 });
    expect(resolveSize("carousel")).toEqual({ width: 1080, height: 1080 });
    expect(Object.keys(PRESETS)).toEqual(["linkedin_post", "story", "carousel"]);
  });

  it("custom exige enteros entre 1 y 4096", () => {
    expect(resolveSize("custom", "1200", "628")).toEqual({ width: 1200, height: 628 });
    expect(resolveSize("custom", MAX_DESIGN_SIZE, 1)).toEqual({ width: 4096, height: 1 });
    for (const [w, h] of [[4097, 100], [0, 100], [100, -1], [10.5, 10], ["", "10"], [undefined, 10], ["abc", "10"]]) {
      expect(resolveSize("custom", w, h)).toBeNull();
    }
    expect(resolveSize("instagram")).toBeNull();
    expect(isPreset("custom")).toBe(true);
  });
});

describe("lib/editor/fonts y colors", () => {
  it("la lista de fuentes no está vacía y no incluye URLs", () => {
    expect(FONTS.length).toBeGreaterThan(0);
    for (const font of FONTS) expect(font).not.toMatch(/https?:|\/\/|url\(|\.woff|\.ttf/i);
    expect(isFont(DEFAULT_FONT)).toBe(true);
    expect(isFont("Comic Sans MS")).toBe(false);
  });

  it("normaliza hex y rechaza otros formatos", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("#A1B2C3")).toBe("#a1b2c3");
    for (const bad of ["red", "#12345", "rgb(0,0,0)", "url(x)", 3]) expect(normalizeHex(bad)).toBeNull();
    for (const color of PALETTE) expect(normalizeHex(color)).toBe(color);
  });
});

describe("lib/editor/schema", () => {
  it("emptyDocument usa el tamaño del preset", () => {
    expect(emptyDocument("story")).toEqual({ version: 1, width: 1080, height: 1920, background: "#ffffff", layers: [] });
    expect(emptyDocument("custom", { width: 800, height: 600 }).width).toBe(800);
    expect(reason(() => emptyDocument("custom"))).toBe("invalid");
  });

  it("sanea: descarta claves ajenas y conserva solo capas conocidas", () => {
    const doc = sanitizeDocument({
      ...base, extra: "x", background: "#FFF",
      layers: [
        { ...text, onclick: "alert(1)", fontFamily: "https://evil/font.woff" },
        { id: "s1", type: "shape", shape: "ellipse", x: 0, y: 0, width: 10, height: 10, rotation: 0, fill: "#000", stroke: "nope", locked: true },
        { id: "i1", type: "image", x: 0, y: 0, width: 10, height: 10, rotation: 0, bucket: "design-assets", path: "ws/d/a.png" },
        { id: "v1", type: "video", x: 0, y: 0, width: 10, height: 10, rotation: 0 },
        { id: "s2", type: "shape", shape: "star", x: 0, y: 0, width: 10, height: 10, rotation: 0 },
        { id: "i2", type: "image", x: 0, y: 0, width: 10, height: 10, rotation: 0, src: "https://example.com/a.png" },
        { id: "i3", type: "image", x: 0, y: 0, width: 10, height: 10, rotation: 0, bucket: "otro", path: "a/b.png" },
        { id: "i4", type: "image", x: 0, y: 0, width: 10, height: 10, rotation: 0, bucket: "design-assets", path: "a/../b.png" },
        { ...text, id: "t1" },
        { ...text, id: "bad id!" },
        { ...text, id: "t2", x: "10" },
      ],
    });
    expect(Object.keys(doc).sort()).toEqual(["background", "height", "layers", "version", "width"]);
    expect(doc.background).toBe("#ffffff");
    expect(doc.layers.map((layer) => layer.id)).toEqual(["t1", "s1", "i1"]);
    expect(doc.layers[0]).toEqual({ ...text, fontFamily: DEFAULT_FONT });
    expect(doc.layers[1]).toEqual({
      id: "s1", type: "shape", shape: "ellipse", x: 0, y: 0, width: 10, height: 10, rotation: 0,
      fill: "#000000", stroke: "#1f2937", strokeWidth: 0, locked: true,
    });
  });

  it("rechaza documentos sin la forma mínima", () => {
    for (const bad of [null, [], "x", { ...base }, { ...base, layers: {} }, { ...base, version: 2, layers: [] }, { ...base, width: 5000, layers: [] }]) {
      expect(reason(() => sanitizeDocument(bad))).toBe("invalid");
    }
  });

  it("rechaza más de 5 MB", () => {
    const huge = { ...base, layers: [{ ...text, text: "a".repeat(MAX_DOCUMENT_BYTES) }] };
    expect(reason(() => sanitizeDocument(huge))).toBe("too_large");
  });

  it("rechaza data-URL grandes y acepta pequeñas", () => {
    const image = { id: "i", type: "image", x: 0, y: 0, width: 1, height: 1, rotation: 0 };
    const big = `data:image/png;base64,${"A".repeat(MAX_DATA_URL_BYTES)}`;
    expect(reason(() => sanitizeDocument({ ...base, layers: [{ ...image, src: big }] }))).toBe("image_too_large");
    const small = "data:image/png;base64,iVBORw0KGgo=";
    expect(sanitizeDocument({ ...base, layers: [{ ...image, src: small }] }).layers).toEqual([{ ...image, src: small }]);
  });
});

describe("lib/editor: utilidades", () => {
  it("valida imágenes subidas y arma la ruta workspace/diseño/archivo", () => {
    expect(validateDesignAsset({ type: "image/png", size: 10 })).toBeNull();
    expect(validateDesignAsset({ type: "image/gif", size: 10 })).not.toBeNull();
    expect(validateDesignAsset({ type: "image/jpeg", size: 20 * 1024 * 1024 + 1 })).not.toBeNull();
    expect(designAssetPath("w", "d", "f", "image/jpeg")).toBe("w/d/f.jpg");
  });

  it("exporta al tamaño real con calidad JPG 0,92", () => {
    expect(exportOptions("jpg", { width: 1080, height: 1920 }, 0.5)).toEqual({
      x: 0, y: 0, width: 540, height: 960, pixelRatio: 2, mimeType: "image/jpeg", quality: JPG_QUALITY,
    });
    expect(exportOptions("png", { width: 100, height: 100 }, 1)).not.toHaveProperty("quality");
    expect(exportFileName("  ", "png")).toBe("diseno.png");
  });

  it("nombres, uuid y tablas ausentes", () => {
    expect(cleanName("  Hola  ", 10)).toBe("Hola");
    expect(cleanName("   ", 10)).toBeNull();
    expect(cleanName("x".repeat(11), 10)).toBeNull();
    expect(isUuid("00000000-0000-0000-0000-0000000000b1")).toBe(true);
    expect(isUuid("../x")).toBe(false);
    expect(isMissingTable("PGRST205")).toBe(true);
    expect(isMissingTable("42501")).toBe(false);
  });
});
