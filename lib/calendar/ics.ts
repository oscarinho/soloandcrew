// Generador iCalendar (RFC 5545) puro (K1): eventos de día completo para las
// tareas con fecha. Sin dependencias ni acceso a red o base de datos.
import { addDays, isIsoDate } from "@/lib/dates";

export const ICS_PRODID = "-//Solo & Crew//Calendario//ES";
const CRLF = "\r\n";
const MAX_OCTETS = 75;

export type IcsEvent = {
  uid: string;
  // Día completo, "YYYY-MM-DD".
  date: string;
  summary: string;
  description?: string | null;
};

// Escapado de TEXT (RFC 5545 §3.3.11): \ ; , y saltos de línea.
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

// Plegado (RFC 5545 §3.1): líneas de como máximo 75 octetos UTF-8; las de
// continuación empiezan con un espacio, que cuenta dentro de los 75. Nunca
// corta un carácter multibyte.
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= MAX_OCTETS) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > MAX_OCTETS) {
      out.push(current);
      current = " ";
      size = 1;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join(CRLF);
}

function compactDate(date: string): string {
  return date.replace(/-/g, "");
}

// DTSTAMP en UTC: 20261128T120000Z.
export function formatUtcStamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function taskUid(taskId: string): string {
  return `task-${taskId}@soloandcrew`;
}

export function buildIcs(events: readonly IcsEvent[], now: Date = new Date()): string {
  const stamp = formatUtcStamp(now);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:${ICS_PRODID}`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) {
    if (!isIsoDate(e.date)) throw new RangeError(`Fecha inválida: ${e.date}`);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(e.date)}`,
      // DTEND es exclusivo: el día siguiente marca un evento de un solo día.
      `DTEND;VALUE=DATE:${compactDate(addDays(e.date, 1))}`,
      `SUMMARY:${escapeText(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    lines.push("TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}
