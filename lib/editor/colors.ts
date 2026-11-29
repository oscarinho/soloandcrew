// Paleta simple; el selector libre acepta cualquier hex #rrggbb.
export const PALETTE = [
  "#ffffff", "#000000", "#1f2937", "#6b7280", "#e5e7eb",
  "#dc2626", "#ea580c", "#facc15", "#16a34a", "#0d9488",
  "#2563eb", "#7c3aed", "#db2777",
] as const;

const hex = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

// Devuelve el color en #rrggbb minúsculas, o null si no es un hex válido.
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string" || !hex.test(value)) return null;
  const raw = value.slice(1).toLowerCase();
  return raw.length === 3 ? `#${raw.split("").map((c) => c + c).join("")}` : `#${raw}`;
}
