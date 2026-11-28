// B1b — funciones puras de lib/brand/validation.ts (pantalla Marca).
import { describe, expect, it } from "vitest";
import {
  BRAND_FONTS,
  draftFromApproved,
  fontStack,
  isHexColor,
  isWorkspaceLogoPath,
  LOGO_MAX_BYTES,
  logoPath,
  parseLines,
  validateColors,
  validateDraftForm,
  validateFonts,
  validateLogoFile,
} from "@/lib/brand/validation";
import { NAV_SECTIONS } from "@/lib/nav";

const WS = "00000000-0000-0000-0000-0000000000b1";
const OTHER_WS = "00000000-0000-0000-0000-0000000000b2";
const FILE = "11111111-2222-4333-8444-555555555555";

describe("colores", () => {
  it("acepta solo #RRGGBB", () => {
    expect(isHexColor("#1F4E79")).toBe(true);
    expect(isHexColor("#abcdef")).toBe(true);
    for (const bad of ["1F4E79", "#FFF", "#GGGGGG", "#1F4E790", "", null, 123]) expect(isHexColor(bad)).toBe(false);
  });

  it("normaliza a mayúsculas, descarta filas vacías y quitadas", () => {
    const v = validateColors(["Primario", "Acento", "", "Borrar"], ["#1f4e79", "#F2A541", "#000000", "#111111"], ["3"]);
    expect(v).toEqual({
      ok: true,
      value: [
        { name: "Primario", hex: "#1F4E79" },
        { name: "Acento", hex: "#F2A541" },
      ],
    });
  });

  it("hex inválido falla", () => {
    expect(validateColors(["Primario"], ["rojo"]).ok).toBe(false);
  });

  it("renombrar conserva el hex de su fila", () => {
    expect(validateColors(["  Azul marca "], ["#1F4E79"])).toEqual({
      ok: true,
      value: [{ name: "Azul marca", hex: "#1F4E79" }],
    });
  });
});

describe("tipografías", () => {
  it("solo de la lista corta (o vacío = sistema)", () => {
    expect(validateFonts("Georgia", "Inter")).toEqual({ ok: true, value: { heading: "Georgia", body: "Inter" } });
    expect(validateFonts("", "")).toEqual({ ok: true, value: { heading: "", body: "" } });
    expect(validateFonts("Comic Neue", "Inter").ok).toBe(false);
    expect(validateFonts("Georgia", "url(evil)").ok).toBe(false);
  });

  it("font-family siempre lleva respaldo del sistema y no deja inyectar CSS", () => {
    for (const f of BRAND_FONTS) expect(fontStack(f.name)).toMatch(/(sans-serif|serif|monospace)$/);
    expect(fontStack("")).toContain("system-ui");
    const odd = fontStack('Rara"; color: red; {');
    expect(odd).not.toMatch(/[;{}]/);
    expect(odd).toContain("system-ui");
  });
});

describe("voz", () => {
  it("una entrada por línea, sin vacías", () => {
    expect(parseLines("uno\n\n  dos  \r\ntres", "Ejemplos")).toEqual({ ok: true, value: ["uno", "dos", "tres"] });
    expect(parseLines(Array(21).fill("x").join("\n"), "Ejemplos").ok).toBe(false);
  });

  it("formulario completo", () => {
    const v = validateDraftForm({
      colorNames: ["Primario", "Acento"],
      colorHexes: ["#1F4E79", "#F2A541"],
      heading: "Georgia",
      body: "Inter",
      voice: " Cercana ",
      voiceExamples: "Hola\nListo",
      avoid: "jerga",
    });
    expect(v).toEqual({
      ok: true,
      value: {
        colors: [
          { name: "Primario", hex: "#1F4E79" },
          { name: "Acento", hex: "#F2A541" },
        ],
        fonts: { heading: "Georgia", body: "Inter" },
        voice: "Cercana",
        voice_examples: ["Hola", "Listo"],
        avoid: ["jerga"],
      },
    });
  });
});

describe("logos", () => {
  it("valida tipo, extensión y tamaño", () => {
    expect(validateLogoFile({ name: "logo.png", type: "image/png", size: 1000 })).toEqual({ ok: true, value: "png" });
    expect(validateLogoFile({ name: "logo.JPEG", type: "image/jpeg", size: 1000 })).toEqual({ ok: true, value: "jpg" });
    expect(validateLogoFile({ name: "logo.svg", type: "image/svg+xml", size: 1000 }).ok).toBe(true);
    expect(validateLogoFile({ name: "logo.webp", type: "image/webp", size: LOGO_MAX_BYTES }).ok).toBe(true);
    expect(validateLogoFile({ name: "logo.gif", type: "image/gif", size: 1000 }).ok).toBe(false);
    expect(validateLogoFile({ name: "logo.png", type: "image/jpeg", size: 1000 }).ok).toBe(false);
    expect(validateLogoFile({ name: "logo", type: "image/png", size: 1000 }).ok).toBe(false);
    expect(validateLogoFile({ name: "logo.png", type: "image/png", size: 0 }).ok).toBe(false);
    expect(validateLogoFile({ name: "logo.png", type: "image/png", size: LOGO_MAX_BYTES + 1 }).ok).toBe(false);
  });

  it("la ruta generada siempre queda bajo el workspace", () => {
    const p = logoPath(WS, FILE, "png");
    expect(p).toBe(`${WS}/logos/${FILE}.png`);
    expect(isWorkspaceLogoPath(WS, p)).toBe(true);
    expect(isWorkspaceLogoPath(OTHER_WS, p)).toBe(false);
    expect(logoPath(WS.toUpperCase(), FILE.toUpperCase(), "PNG")).toBe(`${WS}/logos/${FILE}.png`);
  });

  it("rechaza ids o extensiones que escaparían de la carpeta", () => {
    expect(() => logoPath("../otro", FILE, "png")).toThrow();
    expect(() => logoPath(WS, "../../x", "png")).toThrow();
    expect(() => logoPath(WS, FILE, "png/../../x")).toThrow();
    expect(() => logoPath(WS, FILE, "exe")).toThrow();
    for (const bad of [
      `${WS}/logos/../${OTHER_WS}/logos/${FILE}.png`,
      `${WS}/otros/${FILE}.png`,
      `${WS}/logos/${FILE}.gif`,
      `/${WS}/logos/${FILE}.png`,
      null,
    ])
      expect(isWorkspaceLogoPath(WS, bad)).toBe(false);
  });
});

describe("borrador a partir de la aprobada", () => {
  it("sin aprobada: borrador vacío", () => {
    expect(draftFromApproved(WS, null)).toEqual({
      colors: [],
      fonts: { heading: "", body: "" },
      voice: null,
      voice_examples: [],
      avoid: [],
      logo_paths: [],
    });
  });

  it("copia colores, tipografías, voz y logos del workspace", () => {
    const logo = logoPath(WS, FILE, "svg");
    const approved = {
      colors: [
        { name: "Primario", hex: "#1F4E79" },
        { name: "Acento", hex: "#F2A541" },
      ],
      fonts: { heading: "Georgia", body: "Inter" },
      voice: "Cercana y directa.",
      voice_examples: ["Te cuento en dos líneas."],
      avoid: ["jerga técnica"],
      logo_paths: [logo, logoPath(OTHER_WS, FILE, "png")],
    };
    const draft = draftFromApproved(WS, approved);
    expect(draft).toEqual({
      colors: approved.colors,
      fonts: { heading: "Georgia", body: "Inter" },
      voice: "Cercana y directa.",
      voice_examples: ["Te cuento en dos líneas."],
      avoid: ["jerga técnica"],
      logo_paths: [logo],
    });
    // Copia, no referencia: editar el borrador no toca la aprobada.
    draft.voice_examples.push("otro");
    expect(approved.voice_examples).toHaveLength(1);
  });

  it("descarta tipografías fuera de la lista y colores mal formados", () => {
    const draft = draftFromApproved(WS, {
      colors: [{ name: "Ok", hex: "#000000" }, { name: "Mal", hex: "red" }, "x"],
      fonts: { heading: "Fuente Rara", body: 3 },
      voice: "  ",
      voice_examples: null,
      avoid: null,
      logo_paths: null,
    });
    expect(draft.colors).toEqual([{ name: "Ok", hex: "#000000" }]);
    expect(draft.fonts).toEqual({ heading: "", body: "" });
    expect(draft.voice).toBeNull();
  });
});

describe("navegación", () => {
  it("Marca está lista", () => {
    expect(NAV_SECTIONS.find((s) => s.label === "Marca")?.ready).toBe(true);
  });
});
