// Fuentes del sistema: sin CDN y sin paquetes de fuentes.
export const FONTS = ["system-ui", "Georgia", "Times New Roman", "Arial", "Courier New", "Verdana"] as const;
export type Font = (typeof FONTS)[number];
export const DEFAULT_FONT: Font = "system-ui";

export function isFont(value: unknown): value is Font {
  return typeof value === "string" && (FONTS as readonly string[]).includes(value);
}
