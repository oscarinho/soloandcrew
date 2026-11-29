// Fecha y hora con zona (E1). Funciones puras: convierten entre la hora local
// que elige la persona (zona IANA del perfil) y el instante UTC que guarda
// content_piece.planned_for (timestamptz). No dependen de la zona del servidor.
import { formatDay, isIsoDate } from "@/lib/dates";
import { DEFAULT_TIMEZONE } from "@/lib/profile";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isLocalTime(value: unknown): value is string {
  return typeof value === "string" && TIME_RE.test(value);
}

export function safeTimezone(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function partsIn(instant: Date, timeZone: string): Parts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p: Record<string, number> = {};
  for (const { type, value } of fmt.formatToParts(instant)) {
    if (type !== "literal") p[type] = Number(value);
  }
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second };
}

// Diferencia (ms) entre la hora local de la zona y UTC en ese instante.
function offsetMs(instant: Date, timeZone: string): number {
  const p = partsIn(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

// "YYYY-MM-DD" + "HH:MM" en la zona dada → instante UTC. En un salto de horario
// de verano (hora que no existe) se usa la hora posterior al salto.
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  if (!isIsoDate(date)) throw new RangeError(`Fecha inválida: ${date}`);
  if (!isLocalTime(time)) throw new RangeError(`Hora inválida: ${time}`);
  const tz = safeTimezone(timeZone);
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  const first = wall - offsetMs(new Date(wall), tz);
  // Segunda pasada: el desfase puede cambiar entre la suposición y el resultado (DST).
  const second = wall - offsetMs(new Date(first), tz);
  // Gana el candidato que reproduce la hora local (el más temprano si hay dos, en
  // la hora repetida). Si ninguno (hora inexistente), el posterior al salto.
  const matches = [first, second].filter((c) => {
    const p = partsIn(new Date(c), tz);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) === wall;
  });
  return new Date(matches.length ? Math.min(...matches) : Math.max(first, second));
}

// Instante (ISO o Date) → fecha y hora locales en la zona dada.
export function utcToZoned(instant: string | Date, timeZone: string | null | undefined): { date: string; time: string } {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(d.getTime())) throw new RangeError("Instante inválido");
  const p = partsIn(d, safeTimezone(timeZone));
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}

// «mar, 1 dic · 09:00» en la zona dada; null sin fecha.
export function plannedLabel(plannedFor: string | null, timeZone: string | null | undefined): string | null {
  if (!plannedFor) return null;
  const { date, time } = utcToZoned(plannedFor, timeZone);
  return `${formatDay(date)} · ${time}`;
}

// Límites UTC [start, end) de los días locales from..to (ambos incluidos).
export function zonedDayBounds(from: string, to: string, timeZone: string): { start: string; end: string } {
  const [y, m, d] = to.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return {
    start: zonedToUtc(from, "00:00", timeZone).toISOString(),
    end: zonedToUtc(next, "00:00", timeZone).toISOString(),
  };
}
