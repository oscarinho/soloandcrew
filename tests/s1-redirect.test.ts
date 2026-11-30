// S1 — `next` robusto: nunca redirige fuera de la app.
import { describe, expect, it } from "vitest";
import { DEFAULT_AFTER_LOGIN, safeNextPath } from "@/lib/auth/redirect";

const APP = "https://soloandcrew.vercel.app";

const BAD = [
  "",
  "//evil.com",
  "/\\evil.com",
  "/%2F%2Fevil.com",
  "/%5Cevil.com",
  "/foo%5Cbar",
  "/foo%5cbar",
  "/%09/evil.com",
  "/foo%00bar",
  "/foo%C2%85bar",
  "/foo%20bar",
  "/foo%E3%80%80bar",
  "/foo%3Fbar%20baz",
  "/foo?q=%09",
  "/foo?q=%5C",
  "/foo#bar?baz=%20",
  "/.//evil.com",
  "%2F%2Fevil.com",
  "https://evil.com",
  "javascript:alert(1)",
  " /evil.com",
  "/\t/evil.com",
  "/espacio/../\\evil.com",
  "/　/evil.com",
  "/ /evil.com",
  "/\n/evil.com",
  `/${"a".repeat(2999)}`,
];

const GOOD: Array<[string, string]> = [
  ["/espacio/tareas?x=1#a", "/espacio/tareas?x=1#a"],
  ["/espacio/personas/abc", "/espacio/personas/abc"],
];

describe("S1 safeNextPath", () => {
  it.each(BAD)("rechaza %j", (input) => {
    expect(safeNextPath(input)).toBe(DEFAULT_AFTER_LOGIN);
  });

  it("rechaza null y undefined", () => {
    expect(safeNextPath(null)).toBe(DEFAULT_AFTER_LOGIN);
    expect(safeNextPath(undefined)).toBe(DEFAULT_AFTER_LOGIN);
  });

  it("la cadena larga mide 3000 caracteres", () => {
    expect(`/${"a".repeat(2999)}`).toHaveLength(3000);
  });

  it.each(GOOD)("conserva %j", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it("toda salida se queda en el origen de la app", () => {
    for (const input of [...BAD, ...GOOD.map(([i]) => i)]) {
      expect(new URL(safeNextPath(input), APP).origin).toBe(APP);
    }
  });
});
