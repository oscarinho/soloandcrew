// Búsqueda del CRM (C2): término de ?q= y página de ?page=. Funciones puras.
export const PAGE_SIZE = 50;
export const SEARCH_MAX = 100;

// Término limpio: sin espacios sobrantes, máximo SEARCH_MAX caracteres.
export function normalizeSearchTerm(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
}

export function parsePage(raw: unknown): number {
  const n = typeof raw === "string" && /^\d{1,6}$/.test(raw) ? Number(raw) : 1;
  return n >= 1 ? n : 1;
}

// Rango inclusivo de PostgREST. Pide una fila de más para saber si hay otra página.
export function pageRange(page: number): { from: number; to: number } {
  const from = (page - 1) * PAGE_SIZE;
  return { from, to: from + PAGE_SIZE };
}

// Escapa los comodines de LIKE (\, % y _) para que se busquen literalmente.
// PostgREST convierte «*» en «%», así que también se quita.
export function escapeLike(term: string): string {
  return term.replace(/\*/g, "").replace(/[\\%_]/g, (c) => `\\${c}`);
}

// Valor entre comillas para un filtro or() de PostgREST: así las comas, puntos
// y paréntesis del término no rompen la sintaxis. Dentro, \ y " van escapados.
function quoteFilterValue(value: string): string {
  return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

// Filtro or() con ilike «contiene» sobre varias columnas. null si no hay término.
export function ilikeOrFilter(columns: readonly string[], term: string): string | null {
  const escaped = escapeLike(normalizeSearchTerm(term));
  if (!escaped) return null;
  const value = quoteFilterValue(`*${escaped}*`);
  return columns.map((c) => `${c}.ilike.${value}`).join(",");
}
