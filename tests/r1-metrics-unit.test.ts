import { describe, expect, it } from "vitest";
import { isoWeekStart, median, parseMetrics, percentile, valueShare, wipState } from "@/lib/tasks/metrics";
import { validateTask } from "@/lib/tasks/validation";

describe("R1 métricas de tareas", () => {
  it("interpola mediana y p85 con valores desordenados sin mutarlos", () => {
    expect(median([])).toBeNull();
    expect(percentile([], 0.85)).toBeNull();
    expect(median([4])).toBe(4);
    expect(percentile([4], 0.85)).toBe(4);
    const values = [8, 2, 6, 4];
    expect(median(values)).toBe(5);
    expect(percentile(values, 0.85)).toBeCloseTo(7.1);
    expect(median([8, 2, 4])).toBe(4);
    expect(percentile([8, 2, 4], 0.85)).toBeCloseTo(6.8);
    expect(values).toEqual([8, 2, 6, 4]);
  });

  it("empieza la semana a medianoche del lunes en Guayaquil", () => {
    const zone = "America/Guayaquil";
    expect(isoWeekStart(new Date("2026-11-30T04:59:59Z"), zone)).toBe("2026-11-23");
    expect(isoWeekStart(new Date("2026-11-30T05:00:00Z"), zone)).toBe("2026-11-30");
  });

  it("distingue los tres estados del límite", () => {
    expect(wipState(2, 3)).toBe("ok");
    expect(wipState(3, 3)).toBe("al_limite");
    expect(wipState(4, 3)).toBe("excedido");
  });

  it("incluye las tareas sin etiqueta en el porcentaje de vende", () => {
    expect(valueShare({ vende: 0, construye: 0, mantiene: 0, sin_valor: 0 })).toBe(0);
    expect(valueShare({ vende: 2, construye: 0, mantiene: 0, sin_valor: 2 })).toBe(50);
  });

  it("rechaza JSON con fechas, conteos, rangos o campos inesperados", () => {
    const valid = {
      throughput: [{ week_start: "2026-11-30", done: 0 }],
      cycle_days: null,
      wip: { in_progress: 1, limit: 3 },
      value_4w: { vende: 0, construye: 0, mantiene: 0, sin_valor: 0 },
    };
    expect(parseMetrics(valid)).toEqual(valid);
    expect(parseMetrics(null)).toBeNull();
    expect(parseMetrics({ ...valid, throughput: [] })).toBeNull();
    expect(parseMetrics({ ...valid, throughput: [{ week_start: "2026-02-30", done: 0 }] })).toBeNull();
    expect(parseMetrics({ ...valid, throughput: [{ week_start: "2026-11-30", done: "0" }] })).toBeNull();
    expect(parseMetrics({ ...valid, wip: { in_progress: 1, limit: 0 } })).toBeNull();
    expect(parseMetrics({ ...valid, cycle_days: { median: 0, p85: 0, n: 0 } })).toBeNull();
    expect(parseMetrics({ ...valid, extra: true })).toBeNull();
  });

  it("distingue omitir la etiqueta, quitarla y escoger un valor", () => {
    expect(validateTask({ title: "Tarea" })).not.toHaveProperty("value.value_tag");
    expect(validateTask({ title: "Tarea", value_tag: "" })).toHaveProperty("value.value_tag", null);
    expect(validateTask({ title: "Tarea", value_tag: "vende" })).toHaveProperty("value.value_tag", "vende");
    expect(validateTask({ title: "Tarea", value_tag: "otra" })).toMatchObject({ ok: false });
  });
});
