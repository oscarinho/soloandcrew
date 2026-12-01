// O7 — Barra lateral única con todos los módulos.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { activeSectionHref, NAV_SECTIONS } from "@/lib/nav";

const root = join(__dirname, "..");
const MODULES = ["tableros", "biblioteca", "pizarra", "documentos", "identidad", "generacion", "editor"];

describe("O7 · lib/nav", () => {
  it("no repite rutas ni etiquetas y todas están listas", () => {
    const hrefs = NAV_SECTIONS.map((s) => s.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(new Set(NAV_SECTIONS.map((s) => s.label)).size).toBe(NAV_SECTIONS.length);
    expect(NAV_SECTIONS.every((s) => s.ready)).toBe(true);
  });

  it("incluye cada módulo con lib/modules/<nombre>.ts, con su moduleLink", async () => {
    const files = readdirSync(join(root, "lib/modules")).filter((f) => f.endsWith(".ts"));
    for (const name of MODULES) expect(files).toContain(`${name}.ts`);
    for (const file of files) {
      const { moduleLink } = (await import(`../lib/modules/${file.replace(/\.ts$/, "")}.ts`)) as {
        moduleLink: { href: string; label: string };
      };
      expect(NAV_SECTIONS).toContainEqual(expect.objectContaining({ href: moduleLink.href, label: moduleLink.label, ready: true }));
    }
  });

  it("cada sección tiene su página", () => {
    for (const { href } of NAV_SECTIONS) {
      expect(existsSync(join(root, "app", href, "page.tsx")), href).toBe(true);
    }
  });

  it("scripts/fix-pr-types.sh pasa bash -n (y shellcheck si está instalado)", () => {
    const script = join(root, "scripts/fix-pr-types.sh");
    expect(spawnSync("bash", ["-n", script], { encoding: "utf8" }).status).toBe(0);
    const check = spawnSync("shellcheck", [script], { encoding: "utf8" });
    if (!check.error) expect(check.stdout + check.stderr).toBe("");
  });

  it("marca el módulo activo en subrutas", () => {
    expect(activeSectionHref("/espacio/biblioteca/abc")).toBe("/espacio/biblioteca");
    expect(activeSectionHref("/espacio/generacion")).toBe("/espacio/generacion");
    expect(activeSectionHref("/espacio/editor/abc")).toBe("/espacio/editor");
  });
});
