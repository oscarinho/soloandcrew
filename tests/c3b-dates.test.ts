// C3b — funciones puras de lib/dates.ts y lib/tasks/validation.ts.
import { describe, expect, it } from "vitest";
import { addDays, dayRange, diffDays, dueBucket, isIsoDate, startOfWeek, todayIn } from "@/lib/dates";
import { parseTaskStatus, validateTask, validateTaskLinks } from "@/lib/tasks/validation";

describe("lib/dates", () => {
  it("a las 2026-11-28T03:00Z en America/Guayaquil todavía es el 27", () => {
    const now = new Date("2026-11-28T03:00:00Z");
    expect(todayIn("America/Guayaquil", now)).toBe("2026-11-27");
    expect(todayIn("UTC", now)).toBe("2026-11-28");
  });

  it("zona inválida o vacía usa America/Guayaquil", () => {
    const now = new Date("2026-11-28T03:00:00Z");
    expect(todayIn("No/Existe", now)).toBe("2026-11-27");
    expect(todayIn(null, now)).toBe("2026-11-27");
  });

  it("la semana empieza en lunes", () => {
    expect(startOfWeek("2026-11-30")).toBe("2026-11-30"); // lunes
    expect(startOfWeek("2026-11-28")).toBe("2026-11-23"); // sábado
    expect(startOfWeek("2026-11-29")).toBe("2026-11-23"); // domingo
    expect(startOfWeek("2026-12-02")).toBe("2026-11-30"); // miércoles, cruza mes
  });

  it("cambio de mes y de año", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(diffDays("2026-11-28", "2026-12-05")).toBe(7);
  });

  it("rangos de días incluyen ambos extremos", () => {
    expect(dayRange("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(dayRange("2026-12-02", "2026-11-29")).toEqual([]);
  });

  it("secciones de Hoy", () => {
    const today = "2026-11-28";
    expect(dueBucket("2026-11-27", today)).toBe("vencida");
    expect(dueBucket("2026-11-28", today)).toBe("hoy");
    expect(dueBucket("2026-12-05", today)).toBe("proximos");
    expect(dueBucket("2026-12-06", today)).toBe("mas_tarde");
    expect(dueBucket(null, today)).toBe("sin_fecha");
  });

  it("valida fechas ISO reales", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("28/11/2026")).toBe(false);
    expect(() => addDays("x", 1)).toThrow();
  });
});

describe("lib/tasks/validation", () => {
  it("título obligatorio y valores por defecto", () => {
    expect(validateTask({ title: "  " }).ok).toBe(false);
    expect(validateTask({ title: " Llamar " })).toEqual({
      ok: true,
      value: { title: "Llamar", notes: null, status: "pendiente", due_on: null, assignee_membership_id: null },
    });
  });

  it("rechaza estado, fecha o responsable inválidos", () => {
    expect(validateTask({ title: "x", status: "cerrado" }).ok).toBe(false);
    expect(validateTask({ title: "x", due_on: "2026-13-01" }).ok).toBe(false);
    expect(validateTask({ title: "x", assignee_membership_id: "no-uuid" }).ok).toBe(false);
    expect(parseTaskStatus("en_curso")).toBe("en_curso");
    expect(parseTaskStatus("otro")).toBeNull();
  });

  it("enlaces opcionales, pero UUID si llegan", () => {
    expect(validateTaskLinks({})).toEqual({ ok: true, value: { contact_id: null, opportunity_id: null } });
    expect(validateTaskLinks({ contact_id: "x" }).ok).toBe(false);
  });
});
