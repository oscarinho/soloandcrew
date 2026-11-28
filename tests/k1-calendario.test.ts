// K1 — generador .ics, rangos de semana y mes y validación de la ruta de descarga.
import { describe, expect, it } from "vitest";
import { buildIcs, escapeText, foldLine, formatUtcStamp, taskUid } from "@/lib/calendar/ics";
import {
  addMonths,
  calendarRange,
  endOfMonth,
  ICS_MAX_DAYS,
  parseCalendarView,
  parseDateRange,
  startOfMonth,
} from "@/lib/dates";
import { GET } from "@/app/espacio/calendario/ics/route";

const octets = (s: string) => new TextEncoder().encode(s).length;

describe("lib/calendar/ics", () => {
  it("escapa barra invertida, punto y coma, coma y saltos de línea", () => {
    expect(escapeText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });

  it("no pliega líneas de hasta 75 octetos", () => {
    const line = "x".repeat(75);
    expect(foldLine(line)).toBe(line);
  });

  it("pliega por octetos (no caracteres) sin cortar acentos", () => {
    const line = `SUMMARY:${"áé".repeat(40)}`; // 8 + 160 octetos, 88 caracteres
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(octets(p)).toBeLessThanOrEqual(75);
    for (const p of parts.slice(1)) expect(p.startsWith(" ")).toBe(true);
    // Desplegar devuelve la línea original y no hay caracteres rotos.
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join("")).toBe(line);
    expect(folded).not.toContain("�");
  });

  it("genera VCALENDAR con CRLF y VEVENT de día completo", () => {
    const now = new Date("2026-11-28T15:04:05.678Z");
    const ics = buildIcs([{ uid: taskUid("abc"), date: "2026-12-31", summary: "Llamar, a; Ana" }], now);
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    const lines = ics.split("\r\n");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines.some((l) => l.startsWith("PRODID:"))).toBe(true);
    expect(lines).toContain("BEGIN:VEVENT");
    expect(lines).toContain("UID:task-abc@soloandcrew");
    expect(lines).toContain("DTSTAMP:20261128T150405Z");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261231");
    expect(lines).toContain("DTEND;VALUE=DATE:20270101");
    expect(lines).toContain("SUMMARY:Llamar\\, a\\; Ana");
    expect(lines.at(-2)).toBe("END:VCALENDAR");
  });

  it("DTSTAMP en UTC", () => {
    expect(formatUtcStamp(new Date("2026-01-02T03:04:05Z"))).toBe("20260102T030405Z");
  });

  it("rechaza fechas inválidas", () => {
    expect(() => buildIcs([{ uid: "x", date: "2026-02-30", summary: "x" }])).toThrow(RangeError);
  });
});

describe("lib/dates: rangos del calendario", () => {
  it("semana de lunes a domingo, con anterior y siguiente", () => {
    // 2026-11-28 es sábado.
    const r = calendarRange("semana", "2026-11-28");
    expect(r.from).toBe("2026-11-23");
    expect(r.to).toBe("2026-11-29");
    expect(r.prev).toBe("2026-11-16");
    expect(r.next).toBe("2026-11-30");
    // Un domingo pertenece a la semana que empezó el lunes anterior.
    expect(calendarRange("semana", "2026-11-29").from).toBe("2026-11-23");
  });

  it("mes en rejilla de semanas completas", () => {
    // Noviembre 2026: empieza en domingo y termina en lunes.
    const r = calendarRange("mes", "2026-11-15");
    expect(r.monthStart).toBe("2026-11-01");
    expect(r.monthEnd).toBe("2026-11-30");
    expect(r.from).toBe("2026-10-26");
    expect(r.to).toBe("2026-12-06");
    expect(r.prev).toBe("2026-10-01");
    expect(r.next).toBe("2026-12-01");
  });

  it("lista con los días del mes", () => {
    const r = calendarRange("lista", "2028-02-10");
    expect(r.from).toBe("2028-02-01");
    expect(r.to).toBe("2028-02-29");
  });

  it("meses: inicio, fin y saltos de año", () => {
    expect(startOfMonth("2026-12-31")).toBe("2026-12-01");
    expect(endOfMonth("2027-02-14")).toBe("2027-02-28");
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
  });

  it("vista por defecto: semana", () => {
    expect(parseCalendarView("mes")).toBe("mes");
    expect(parseCalendarView("lista")).toBe("lista");
    expect(parseCalendarView("otra")).toBe("semana");
    expect(parseCalendarView(undefined)).toBe("semana");
  });

  it("rango de descarga: hasta 366 días, ambos incluidos", () => {
    expect(parseDateRange("2026-01-01", "2027-01-01")).toEqual({ ok: true, from: "2026-01-01", to: "2027-01-01" });
    expect(ICS_MAX_DAYS).toBe(366);
    expect(parseDateRange("2026-01-01", "2027-01-02").ok).toBe(false);
    expect(parseDateRange("2026-02-01", "2026-01-31").ok).toBe(false);
    expect(parseDateRange("2026-02-30", "2026-03-01").ok).toBe(false);
    expect(parseDateRange(null, "2026-03-01").ok).toBe(false);
  });
});

describe("GET /espacio/calendario/ics", () => {
  it("rechaza rangos mayores de 366 días antes de consultar", async () => {
    const res = await GET(new Request("http://localhost/espacio/calendario/ics?desde=2026-01-01&hasta=2027-01-02"));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("366");
  });

  it("rechaza fechas ausentes o inválidas", async () => {
    const res = await GET(new Request("http://localhost/espacio/calendario/ics?desde=2026-13-01&hasta=2026-12-01"));
    expect(res.status).toBe(400);
  });
});
