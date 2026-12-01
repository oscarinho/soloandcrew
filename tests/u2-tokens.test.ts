// U2 — Tokens visuales: oliva, neutros cálidos y tipografía.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");

function rootBlock(source: string): string {
  const match = source.match(/:root\s*\{([^}]*)\}/);
  if (!match) throw new Error("No se encontró :root en globals.css");
  return match[1];
}

function token(name: string): string | undefined {
  const match = rootBlock(css).match(new RegExp(`--${name}:\\s*([^;]+);`));
  return match?.[1].trim();
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

// Contraste WCAG 2.x.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("U2 · tokens de color", () => {
  it("usa la paleta oliva y neutros cálidos", () => {
    expect(token("primary")).toBe("#5A6B2B");
    expect(token("primary-foreground")).toBe("#FFFFFF");
    expect(token("ring")).toBe("#5A6B2B");
    expect(token("background")).toBe("#FAF7F2");
    expect(token("border")).toBe("#D9D1C2");
    expect(token("muted")).toBe("#EFE9DD");
    expect(token("muted-foreground")).toBe("#4A453C");
    expect(token("sidebar-primary")).toBe("#3F4C1C");
    expect(token("notice")).toBe("#EEF1E0");
    expect(token("notice-border")).toBe("#CDD6A6");
    expect(token("notice-foreground")).toBe("#3F4C1C");
    expect(css).toContain("--color-notice: var(--notice);");
  });

  it("texto blanco sobre el primario cumple AA (4.5:1)", () => {
    const ratio = contrast("#FFFFFF", token("primary")!);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(ratio).toBeCloseTo(5.88, 1);
  });

  it("el primario sobre el fondo crema y el aviso cumplen AA", () => {
    expect(contrast(token("primary")!, token("background")!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("notice-foreground")!, token("notice")!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("muted-foreground")!, token("muted")!)).toBeGreaterThanOrEqual(4.5);
  });

  it("no quedan colores ámbar ni amarillo en app/ ni components/", () => {
    const banned = /#92400e|#b45309|#f0b429|\bamber-/i;
    const accentDefinition = /^\s*--accent:\s*#f0b429;\s*$/i;
    const offenders: string[] = [];
    for (const path of [...files(join(ROOT, "app")), ...files(join(ROOT, "components"))]) {
      const rel = relative(ROOT, path);
      readFileSync(path, "utf8").split("\n").forEach((line, i) => {
        // Única excepción: la definición de --accent en :root de globals.css.
        if (rel === join("app", "globals.css") && accentDefinition.test(line)) return;
        if (banned.test(line)) offenders.push(`${rel}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("los botones primarios y la marca ya no usan accent", () => {
    for (const rel of ["components/ui/button.tsx", "components/shell/brand.tsx"]) {
      expect(readFileSync(join(ROOT, rel), "utf8")).not.toMatch(/\b(bg|border|text)-accent\b/);
    }
    expect(css).not.toMatch(/@apply[^;]*\b(bg|border|text)-accent\b/);
  });
});

describe("U2 · tipografía y forma", () => {
  it("carga Bricolage Grotesque e Inter y no Nunito", () => {
    expect(layout).not.toMatch(/Nunito/);
    expect(layout).toMatch(/Bricolage_Grotesque/);
    expect(layout).toMatch(/\bInter\b/);
    expect(css).toMatch(/--font-sans:\s*var\(--font-body\)/);
    expect(css).toMatch(/--font-display:/);
  });

  it("radios nuevos, tarjetas planas y sin fondo de puntos", () => {
    expect(css).toMatch(/--radius-control:\s*12px;/);
    expect(css).toMatch(/--radius-card:\s*16px;/);
    expect(css).toMatch(/--radius-panel:\s*20px;/);
    expect(css).toMatch(/--shadow-card:\s*0 0 #0000;/);
    expect(css).not.toMatch(/radial-gradient/);
    expect(css).not.toMatch(/background-size:\s*22px/);
  });
});
