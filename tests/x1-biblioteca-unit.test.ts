import { describe, expect, it } from "vitest";
import { matchesMediaSearch, validateMediaMetadata } from "@/lib/biblioteca/metadata";
import { MAX_MEDIA_BYTES, MEDIA_MIMES, mediaKind, validateMediaFile } from "@/lib/biblioteca/mime";
import { mediaStoragePath, sanitizeFileName } from "@/lib/biblioteca/names";

describe("formatos de la biblioteca", () => {
  it("admite los once MIME y asigna el tipo correspondiente", () => {
    expect(MEDIA_MIMES).toEqual([
      "image/png", "image/jpeg", "image/webp", "image/gif",
      "video/mp4", "video/webm", "video/quicktime",
      "audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg",
    ]);
    for (const type of MEDIA_MIMES) {
      expect(mediaKind(type)).toBe(type.split("/")[0]);
      expect(validateMediaFile({ type, size: 1 })).toEqual({ kind: type.split("/")[0] });
    }
  });

  it.each(["", "image/svg+xml", "text/plain", "video/ogg", "application/octet-stream", "constructor"])(
    "rechaza %j",
    (type) => {
      expect(mediaKind(type)).toBeNull();
      expect(validateMediaFile({ type, size: 1 }).error).toBeTruthy();
    },
  );

  it("admite exactamente 50 MiB y rechaza tamaños inválidos", () => {
    expect(MAX_MEDIA_BYTES).toBe(52428800);
    expect(validateMediaFile({ type: "video/mp4", size: MAX_MEDIA_BYTES })).toEqual({ kind: "video" });
    for (const size of [0, -1, 1.5, Infinity, NaN, MAX_MEDIA_BYTES + 1]) {
      expect(validateMediaFile({ type: "video/mp4", size }).error).toBeTruthy();
    }
  });
});

describe("nombres y rutas de Storage", () => {
  it("quita rutas, caracteres de control y caracteres que no admite Storage", () => {
    expect(sanitizeFileName("../fotos/peña.png")).toBe("pena.png");
    expect(sanitizeFileName("C:\\fotos\\a\u0000\n\t\u007fb.gif")).toBe("ab.gif");
    expect(sanitizeFileName("audio🎧.ogg")).toBe("audio_.ogg");
    expect(sanitizeFileName("../")).toBe("archivo");
    expect(sanitizeFileName("..")).toBe("archivo");
  });

  it("trunca a 150 caracteres y preserva la extensión", () => {
    expect(sanitizeFileName(`${"a".repeat(180)}.webp`)).toBe(`${"a".repeat(145)}.webp`);
    expect(sanitizeFileName("a".repeat(180))).toBe("a".repeat(150));
    expect(sanitizeFileName("archivo")).toBe("archivo");
  });

  it("construye la clave del objeto con el espacio, id y nombre seguro", () => {
    const workspace = "00000000-0000-0000-0000-0000000000b1";
    const asset = "ba64f50d-cf75-463b-a954-447f77880159";
    expect(mediaStoragePath(workspace, asset, "../nombre.wav")).toBe(`${workspace}/${asset}/nombre.wav`);
  });
});

describe("metadatos y búsqueda", () => {
  it("normaliza etiquetas y comprueba sus límites", () => {
    expect(validateMediaMetadata({ title: " Título ", description: " ", tags: "NiÑo, , niño, AUDIO" }))
      .toEqual({ metadata: { title: "Título", description: null, tags: ["niño", "audio"] } });
    expect(validateMediaMetadata({ title: " ", description: "", tags: "" }).error).toBeTruthy();
    expect(validateMediaMetadata({ title: "x".repeat(201), description: "", tags: "" }).error).toBeTruthy();
    expect(validateMediaMetadata({ title: "x", description: "", tags: "x".repeat(41) }).error).toBeTruthy();
    const tags = Array.from({ length: 21 }, (_, index) => `tag${index}`).join(",");
    expect(validateMediaMetadata({ title: "x", description: "", tags }).error).toBeTruthy();
  });

  it("busca en título, descripción y etiquetas con caracteres literales", () => {
    const asset = { title: "Cámara", description: "Ventas 20%", tags: ["clip_(1),foto"] };
    for (const q of ["CÁMARA", "20%", "_(1),", ""]) expect(matchesMediaSearch(asset, q)).toBe(true);
    for (const q of ["Ventas 2_", "clip_%", "clip_(1)|foto"]) expect(matchesMediaSearch(asset, q)).toBe(false);
  });
});
