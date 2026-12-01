"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/redirect";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { parseTasks, type ParsedTasks } from "@/lib/byoai/formats/tasks";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { parseTaskStatus, validateTask, validateTaskLinks } from "@/lib/tasks/validation";

const NO_PERMISSION = "No se pudo guardar. Puede que no tengas permiso sobre esa tarea, contacto u oportunidad.";

// Vuelta a la pantalla de origen (solo rutas de /espacio) con ok/error.
function returnPath(formData: FormData): string {
  const raw = formData.get("back");
  const path = safeNextPath(typeof raw === "string" ? raw : null);
  return path === "/espacio" || path.startsWith("/espacio/") || path.startsWith("/espacio?") ? path : "/espacio/tareas";
}

function back(path: string, params: Record<string, string>): never {
  const url = new URL(path, "http://local");
  for (const key of ["ok", "error", "nuevo", "editar"]) url.searchParams.delete(key);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  redirect(`${url.pathname}${url.search}`);
}

function fields(formData: FormData): Record<string, unknown> {
  return Object.fromEntries(formData.entries());
}

async function session(next: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const { data } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = data?.[0]?.id;
  if (!workspaceId) redirect("/espacio");
  return { supabase, workspaceId };
}

function done(): void {
  // Refresca también el aviso calculado después de guardar en Hoy y Tareas.
  revalidatePath("/espacio", "layout");
}

export async function createTask(formData: FormData) {
  const path = returnPath(formData);
  const v = validateTask(fields(formData));
  if (!v.ok) back(path, { nuevo: "1", error: v.error });
  const links = validateTaskLinks(fields(formData));
  if (!links.ok) back(path, { error: links.error });
  const { supabase, workspaceId } = await session(path);
  // company_id lo hereda el trigger de la oportunidad o del contacto.
  const { error } = await supabase.from("task").insert({ workspace_id: workspaceId, ...v.value, ...links.value });
  if (error) back(path, { nuevo: "1", error: NO_PERMISSION });
  done();
  back(path, { ok: "tarea" });
}

export async function updateTask(formData: FormData) {
  const path = returnPath(formData);
  const id = parseUuid(formData.get("id"));
  if (!id) back(path, { error: "Solicitud inválida." });
  const v = validateTask(fields(formData));
  if (!v.ok) back(path, { editar: id, error: v.error });
  // El responsable solo cambia si el formulario lo trae (owner y employee ven el selector).
  const { assignee_membership_id, ...rest } = v.value;
  const patch = formData.has("assignee_membership_id") ? { ...rest, assignee_membership_id } : rest;
  const { supabase } = await session(path);
  const { data, error } = await supabase.from("task").update(patch).eq("id", id).select("id");
  if (error || !data?.length) back(path, { editar: id, error: NO_PERMISSION });
  done();
  back(path, { ok: "tarea" });
}

// Selector de estado (lista y tablero) y botón «Hecha» (status=hecho).
export async function setTaskStatus(formData: FormData) {
  const path = returnPath(formData);
  const id = parseUuid(formData.get("id"));
  const status = parseTaskStatus(formData.get("status"));
  if (!id || !status) back(path, { error: "Solicitud inválida." });
  const { supabase } = await session(path);
  const { data, error } = await supabase.from("task").update({ status }).eq("id", id).select("id");
  if (error || !data?.length) back(path, { error: NO_PERMISSION });
  done();
  back(path, { ok: status === "hecho" ? "hecha" : "estado" });
}


export async function importTasksFromAi(pasted: string, mode: ByoaiMode): Promise<ByoaiResult<ParsedTasks>> {
  if (mode !== "preview" && mode !== "confirm") return byoaiError("Solicitud inválida.");
  const block = extractBlock(pasted, "tasks");
  if (!block.ok) return byoaiError(block.error);
  const parsed = parseTasks(block.value);
  if (parsed.error) return byoaiError(parsed.error);

  const { supabase, workspaceId } = await session("/espacio/tareas");
  if (mode === "preview") return { stage: "preview", data: parsed };
  if (!parsed.rows.length) return byoaiError("No hay tareas válidas para crear.");

  const { error } = await supabase.from("task").insert(parsed.rows.map(({ title, due_on, notes, value }) => ({
    workspace_id: workspaceId, title, due_on, notes, value_tag: value, status: "pendiente",
  })));
  if (error?.code === "42501") return byoaiError("No tienes permiso para crear estas tareas.");
  if (error) return byoaiError("No se pudieron crear las tareas.");

  done();
  return { stage: "done", data: parsed, message: `${parsed.rows.length} tareas creadas, ${parsed.skipped.length} omitidas` };
}
