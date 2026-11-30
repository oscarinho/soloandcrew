import { z } from "zod";
import { parseCsv } from "@/lib/csv";
import { isIsoDate } from "@/lib/dates";
import { TASK_VALUES, type TaskValue } from "@/lib/tasks/validation";

const ROW_LIMIT = 100;
const csvHeaders = ["titulo", "fecha", "notas", "valor"];

const task = z.object({
  title: z.string().trim().min(1, "Falta el título.").max(200, "El título admite hasta 200 caracteres."),
  due_on: z.string().trim().refine((value) => !value || isIsoDate(value), "La fecha no es válida.").nullish(),
  notes: z.string().trim().max(2000, "Las notas admiten hasta 2000 caracteres.").nullish(),
  value: z.union([z.enum(TASK_VALUES), z.literal("")], { message: "El valor no es válido." }).nullish(),
}).strict();

export type ImportedTask = { line: number; title: string; due_on: string | null; notes: string | null; value: TaskValue | null };
export type ParsedTasks = { rows: ImportedTask[]; skipped: { line: number; error: string }[]; error?: string };

function invalid(error: string): ParsedTasks {
  return { rows: [], skipped: [], error };
}

export function parseTasks(text: string): ParsedTasks {
  let candidates: unknown[];
  const source = text.trim();
  const json = source.startsWith("[") || source.startsWith("{");
  if (json) {
    try {
      const value: unknown = JSON.parse(source);
      if (!Array.isArray(value)) return invalid("El JSON debe ser una lista de tareas.");
      candidates = value;
    } catch {
      return invalid("El JSON no es válido.");
    }
  } else {
    const parsed = parseCsv(source, { maxRows: ROW_LIMIT });
    if (!parsed.ok) return invalid(parsed.error);
    const { headers, rows } = parsed.value;
    if (headers.length !== csvHeaders.length || !headers.every((header, i) => header === csvHeaders[i])) {
      return invalid("Usa las columnas titulo,fecha,notas,valor en ese orden.");
    }
    candidates = rows.map(([title, due_on, notes, value]) => ({ title, due_on, notes, value: value.trim() }));
  }

  if (candidates.length > ROW_LIMIT) return invalid(`Se admiten hasta ${ROW_LIMIT} tareas.`);
  if (!candidates.length) return invalid("No hay tareas para revisar.");

  const result: ParsedTasks = { rows: [], skipped: [] };
  candidates.forEach((candidate, i) => {
    const line = i + (json ? 1 : 2);
    const parsed = task.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const error = issue.code === "unrecognized_keys" ? "La tarea tiene campos no admitidos." :
        issue.code === "invalid_type" ? "Los campos de tarea deben ser texto." : issue.message;
      result.skipped.push({ line, error });
      return;
    }
    const { title, due_on, notes, value } = parsed.data;
    result.rows.push({ line, title, due_on: due_on || null, notes: notes || null, value: value || null });
  });
  return result;
}
