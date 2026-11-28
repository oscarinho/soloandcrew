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

// «vie, 28 nov» en español, para fechas de día completo (sin conversión de zona).
export function formatDay(date: string): string {
  return new Intl.DateTimeFormat("es-EC", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    toUtc(date),
  );
}
