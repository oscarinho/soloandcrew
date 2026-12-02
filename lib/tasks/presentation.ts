import { dueBucket } from "@/lib/dates";
import type { TaskStatus } from "./validation";

export function groupTasksByStatus<T extends { status: TaskStatus }>(tasks: readonly T[]): Record<TaskStatus, T[]> {
  const columns: Record<TaskStatus, T[]> = { pendiente: [], en_curso: [], hecho: [] };
  for (const task of tasks) columns[task.status].push(task);
  return columns;
}

export function taskIsOverdue(task: { status: TaskStatus; due_on: string | null }, today: string) {
  return task.status !== "hecho" && dueBucket(task.due_on, today) === "vencida";
}
