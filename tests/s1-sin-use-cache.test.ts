// S1 — Caché por usuario: nadie añade 'use cache' (ni unstable_cache) sin una spec.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const DIRS = ["app", "lib"];
const PATTERN = /(['"`])use cache(?::\s*[\w-]+)?\1|unstable_cache/;
const MESSAGE = "Datos por usuario: no uses 'use cache' sin una spec que defina la llave por usuario y workspace";

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("S1 sin 'use cache'", () => {
  it("app/** y lib/** no usan caché compartida", () => {
    const files = DIRS.flatMap((d) => walk(join(ROOT, d)));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files
      .filter((f) => PATTERN.test(readFileSync(f, "utf8")))
      .map((f) => relative(ROOT, f));
    expect(offenders, `${MESSAGE}: ${offenders.join(", ")}`).toEqual([]);
  });

  it("el patrón detecta las tres formas", () => {
    expect(PATTERN.test("'use cache';")).toBe(true);
    expect(PATTERN.test('"use cache";')).toBe(true);
    expect(PATTERN.test("`use cache`;")).toBe(true);
    expect(PATTERN.test("'use cache: remote';")).toBe(true);
    expect(PATTERN.test('"use cache: private";')).toBe(true);
    expect(PATTERN.test("import { unstable_cache } from 'next/cache'")).toBe(true);
    expect(PATTERN.test("'use client';")).toBe(false);
  });
});
