import type { Database } from "@/lib/supabase/types";

type TaskStatus = Database["public"]["Enums"]["task_status"];
type Due = { due_on: string | null };
type CardDue = Due & { task_id: string | null };

const badges = {
  pendiente: { label: "Pendiente", tone: "neutral" },
  en_curso: { label: "En curso", tone: "info" },
  hecho: { label: "Hecha", tone: "success" },
} as const;

export function cardTaskBadge(task: { status: TaskStatus } | null | undefined) {
  return task ? badges[task.status] : { label: "Tarea enlazada", tone: "neutral" } as const;
}

export function effectiveDue(card: CardDue, task: Due | null | undefined) {
  return card.task_id ? task?.due_on ?? null : card.due_on;
}
