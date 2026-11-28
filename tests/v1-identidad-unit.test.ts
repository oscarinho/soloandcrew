import { describe, expect, it } from "vitest";
import { IDENTITY_MAX_BYTES, identityMimes, validateIdentityFile } from "@/lib/identidad/mime";
import { identityStoragePath, sanitizeFileName } from "@/lib/identidad/names";

describe("archivos de identidad", () => {
  it("admite los MIME por sección y rechaza formatos de otras secciones", () => {
    const kinds = ["photo", "video", "voice"] as const;
    expect(kinds.flatMap(identityMimes)).toEqual([
      "image/jpeg", "image/png", "image/webp", "image/heic",
      "video/mp4", "video/quicktime", "video/webm",
      "audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg",
    ]);
    for (const kind of kinds) {
      for (const mime of identityMimes(kind)) expect(validateIdentityFile(kind, mime, 1)).toBeNull();
      for (const other of kinds.filter((section) => section !== kind)) {
        for (const mime of identityMimes(other)) expect(validateIdentityFile(kind, mime, 1)).toBeTruthy();
      }
      for (const mime of ["", "image/svg+xml", "text/html"]) expect(validateIdentityFile(kind, mime, 1)).toBeTruthy();
    }
  });

  it("acepta 50 MiB exactos", () => {
    expect(IDENTITY_MAX_BYTES).toBe(52428800);
    expect(validateIdentityFile("voice", "audio/ogg", IDENTITY_MAX_BYTES)).toBeNull();
    for (const size of [0, -1, 1.5, Infinity, IDENTITY_MAX_BYTES + 1]) {
      expect(validateIdentityFile("voice", "audio/ogg", size)).toBeTruthy();
    }
  });

  it("limpia rutas y controles, y conserva la extensión al truncar", () => {
    expect(sanitizeFileName("../fotos/peña.heic")).toBe("pena.heic");
    expect(sanitizeFileName("C:\\fotos\\a\u0000\t\u007fb.png")).toBe("ab.png");
    expect(sanitizeFileName("..")).toBe("archivo");
    expect(sanitizeFileName("nombre")).toBe("nombre");
    expect(sanitizeFileName(`${"a".repeat(160)}.heic`)).toBe(`${"a".repeat(145)}.heic`);
    expect(identityStoragePath("espacio", "membresía", "archivo", "../foto.png")).toBe("espacio/membresía/archivo/foto.png");
  });
});
