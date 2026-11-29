// Tamaños predefinidos del editor. Son constantes de la app, no medidas oficiales de ninguna red.
export const MAX_DESIGN_SIZE = 4096;

export const PRESETS = {
  linkedin_post: { label: "Post cuadrado (1080×1080)", width: 1080, height: 1080 },
  story: { label: "Story vertical (1080×1920)", width: 1080, height: 1920 },
  carousel: { label: "Diapositiva de carrusel (1080×1080)", width: 1080, height: 1080 },
} as const;

export type Preset = keyof typeof PRESETS | "custom";
export const PRESET_IDS: readonly Preset[] = ["linkedin_post", "story", "carousel", "custom"];

export function isPreset(value: unknown): value is Preset {
  return typeof value === "string" && (PRESET_IDS as readonly string[]).includes(value);
}

export function isDesignSize(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_DESIGN_SIZE;
}

// Tamaño final de un diseño: el del preset o, en custom, el que indica el usuario dentro del límite.
export function resolveSize(preset: unknown, width?: unknown, height?: unknown): { width: number; height: number } | null {
  if (!isPreset(preset)) return null;
  if (preset !== "custom") return { width: PRESETS[preset].width, height: PRESETS[preset].height };
  const w = typeof width === "string" && width.trim() ? Number(width) : width;
  const h = typeof height === "string" && height.trim() ? Number(height) : height;
  return isDesignSize(w) && isDesignSize(h) ? { width: w, height: h } : null;
}
