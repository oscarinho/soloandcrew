import { z } from "zod";
import { isIsoDate, startOfWeek, todayIn } from "@/lib/dates";

export function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
}

export function median(values: readonly number[]): number | null {
  return percentile(values, 0.5);
}

export function isoWeekStart(date: Date, tz: string): string {
  return startOfWeek(todayIn(tz, date));
}

export function wipState(inProgress: number, limit: number): "ok" | "al_limite" | "excedido" {
  if (inProgress > limit) return "excedido";
  return inProgress === limit ? "al_limite" : "ok";
}

const count = z.number().int().nonnegative();
const valueCounts = z.object({
  vende: count,
  construye: count,
  mantiene: count,
  sin_valor: count,
}).strict();

export function valueShare(value: z.infer<typeof valueCounts>): number {
  const total = value.vende + value.construye + value.mantiene + value.sin_valor;
  return total ? (100 * value.vende) / total : 0;
}

const metrics = z.object({
  throughput: z.array(z.object({
    week_start: z.string().refine(isIsoDate),
    done: count,
  }).strict()).min(1).max(26),
  cycle_days: z.object({
    median: z.number().finite(),
    p85: z.number().finite(),
    n: count.min(1),
  }).strict().nullable(),
  wip: z.object({ in_progress: count, limit: count.min(1).max(20) }).strict(),
  value_4w: valueCounts,
}).strict();

export type TaskMetrics = z.infer<typeof metrics>;

export function parseMetrics(json: unknown): TaskMetrics | null {
  const result = metrics.safeParse(json);
  return result.success ? result.data : null;
}
