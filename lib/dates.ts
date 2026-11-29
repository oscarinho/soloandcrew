// Fechas de día completo (C3b). Funciones puras: «hoy» en la zona del perfil,
// semana que empieza en lunes y rangos de días. Las fechas son "YYYY-MM-DD"
// (columna date de Postgres); la aritmética se hace en UTC para no depender de
// la zona del servidor.
import { DEFAULT_TIMEZONE } from "@/lib/profile";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

function partsIn(timeZone: string, now: Date): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Fecha local de «hoy» en la zona dada; si la zona no es válida, la de por defecto.
export function todayIn(timeZone: string | null | undefined, now: Date = new Date()): string {
  try {
    return partsIn(timeZone || DEFAULT_TIMEZONE, now);
  } catch {
    return partsIn(DEFAULT_TIMEZONE, now);
  }
}

function toUtc(date: string): Date {
  if (!isIsoDate(date)) throw new RangeError(`Fecha inválida: ${date}`);
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

// Lunes de la semana de la fecha (ISO 8601: la semana empieza en lunes).
export function startOfWeek(date: string): string {
  const dow = toUtc(date).getUTCDay(); // 0 = domingo
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

// Días entre dos fechas (b - a).
export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}

// Fechas de from a to, ambas incluidas (vacío si to < from).
export function dayRange(from: string, to: string): string[] {
  const n = diffDays(from, to);
  return Array.from({ length: Math.max(0, n + 1) }, (_, i) => addDays(from, i));
}

export type DueBucket = "vencida" | "hoy" | "proximos" | "mas_tarde" | "sin_fecha";

// Sección de Hoy para una fecha límite: vencida, hoy, próximos N días o más tarde.
export function dueBucket(dueOn: string | null, today: string, days = 7): DueBucket {
  if (!dueOn) return "sin_fecha";
  const n = diffDays(today, dueOn);
  if (n < 0) return "vencida";
  if (n === 0) return "hoy";
  if (n <= days) return "proximos";
  return "mas_tarde";
}

// --- Calendario (K1) ---

// Primer día del mes de la fecha.
export function startOfMonth(date: string): string {
  toUtc(date);
  return `${date.slice(0, 7)}-01`;
}

// Primer día del mes desplazado n meses.
export function addMonths(date: string, months: number): string {
  const d = toUtc(startOfMonth(date));
  d.setUTCMonth(d.getUTCMonth() + months);
  return fromUtc(d);
}

// Último día del mes de la fecha.
export function endOfMonth(date: string): string {
  return addDays(addMonths(date, 1), -1);
}

export type CalendarView = "semana" | "mes" | "lista";

export function parseCalendarView(raw: unknown): CalendarView {
  return raw === "mes" || raw === "lista" ? raw : "semana";
}

export type CalendarRange = {
  view: CalendarView;
  // Días que se muestran (from..to, ambos incluidos).
  from: string;
  to: string;
  // Mes de referencia: en la vista mes se atenúan los días de fuera.
  monthStart: string;
  monthEnd: string;
  // Ancla de la página anterior y siguiente.
  prev: string;
  next: string;
};

// Rango de cada vista: semana de lunes a domingo; mes en rejilla de semanas
// completas (lunes a domingo); lista con los días del mes.
export function calendarRange(view: CalendarView, anchor: string): CalendarRange {
  const monthStart = startOfMonth(anchor);
  const monthEnd = endOfMonth(anchor);
  if (view === "semana") {
    const from = startOfWeek(anchor);
    return { view, from, to: addDays(from, 6), monthStart, monthEnd, prev: addDays(from, -7), next: addDays(from, 7) };
  }
  const prev = addMonths(anchor, -1);
  const next = addMonths(anchor, 1);
  if (view === "mes") {
    const from = startOfWeek(monthStart);
    const to = addDays(startOfWeek(monthEnd), 6);
    return { view, from, to, monthStart, monthEnd, prev, next };
  }
  return { view, from: monthStart, to: monthEnd, monthStart, monthEnd, prev, next };
}

// Máximo de días de un .ics (ambos extremos incluidos).
export const ICS_MAX_DAYS = 366;

export type DateRangeResult = { ok: true; from: string; to: string } | { ok: false; error: string };

// Valida desde/hasta (YYYY-MM-DD, ambos incluidos) para la descarga .ics.
export function parseDateRange(from: unknown, to: unknown, maxDays = ICS_MAX_DAYS): DateRangeResult {
  if (!isIsoDate(from) || !isIsoDate(to)) {
    return { ok: false, error: "Fechas inválidas: usa desde y hasta con formato YYYY-MM-DD." };
  }
  const days = diffDays(from, to) + 1;
  if (days < 1) return { ok: false, error: "La fecha «hasta» es anterior a «desde»." };
  if (days > maxDays) return { ok: false, error: `El rango admite como máximo ${maxDays} días.` };
  return { ok: true, from, to };
}

// «vie, 28 nov» en español, para fechas de día completo (sin conversión de zona).
export function formatDay(date: string): string {
  return new Intl.DateTimeFormat("es-EC", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    toUtc(date),
  );
}
