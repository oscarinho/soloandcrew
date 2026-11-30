// Consultas de tareas (C3b). Reciben el cliente con la sesión del usuario: la RLS
// decide qué tareas ve cada rol (alcance C1 por empresa o asignadas a él).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { TaskStatus } from "./validation";

type Db = SupabaseClient<Database>;

export const TASK_COLUMNS =
  "id, title, notes, status, due_on, assignee_membership_id, contact_id, opportunity_id, company_id, completed_at, started_at, value_tag";

export type TaskRow = {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  due_on: string | null;
  assignee_membership_id: string | null;
  contact_id: string | null;
  opportunity_id: string | null;
  company_id: string | null;
  completed_at: string | null;
};

// Límite de filas por pantalla; sin paginación en esta tarjeta.
export const TASK_LIMIT = 300;

// Responsables posibles: membresías activas con su nombre. La RLS de membership
// solo deja leerlas a owner y employee; para el resto la lista llega vacía.
export async function memberOptions(db: Db, workspaceId: string): Promise<{ id: string; label: string }[]> {
  const { data: members } = await db
    .from("membership")
    .select("id, user_id, role")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  if (!members?.length) return [];
  const { data: profiles } = await db
    .from("profile")
    .select("user_id, display_name")
    .in(
      "user_id",
      members.map((m) => m.user_id),
    );
  const names = new Map((profiles ?? []).map((p) => [p.user_id, p.display_name]));
  return members
    .map((m) => ({ id: m.id, label: `${names.get(m.user_id) ?? "Miembro"} (${m.role})` }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));
}

// Enlace a la ficha del seguimiento: el contacto; si solo hay oportunidad, la pestaña.
export function taskLinkHref(t: Pick<TaskRow, "contact_id" | "opportunity_id">): string | null {
  if (t.contact_id) return `/espacio/personas/${t.contact_id}`;
  if (t.opportunity_id) return "/espacio/personas?tab=oportunidades";
  return null;
}

export async function opportunityTitles(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!unique.length) return new Map();
  const { data } = await db.from("opportunity").select("id, title").in("id", unique);
  return new Map((data ?? []).map((r) => [r.id, r.title]));
}
