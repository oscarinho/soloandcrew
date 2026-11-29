"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { moduleLink } from "@/lib/modules/pizarra";
import { whiteboardContext } from "@/lib/pizarra/context";
import { sanitizeScene, SceneError } from "@/lib/pizarra/scene";
import { isExpectedVersion, isWhiteboardId, TITLE_MAX, whiteboardTitle } from "@/lib/pizarra/validation";
import type { Json } from "@/lib/supabase/types";

const denied = "No tienes permiso para hacer este cambio.";
const titleError = `Escribe un título de hasta ${TITLE_MAX} caracteres.`;
export type Result = { error?: string };
export type SaveResult = { version?: number; conflict?: boolean; tooLarge?: boolean; error?: string };

function refresh(id?: string) {
  revalidatePath(moduleLink.href);
  if (id) revalidatePath(`${moduleLink.href}/${id}`);
}

export async function createWhiteboard(_state: Result, form: FormData): Promise<Result> {
  const context = await whiteboardContext();
  if (!context?.manage) return { error: denied };
  const title = whiteboardTitle(form.get("title"));
  if (!title) return { error: titleError };
  const { data, error } = await context.supabase.from("whiteboard")
    .insert({ workspace_id: context.workspaceId, title }).select("id").single();
  if (error) return { error: "No se pudo crear la pizarra." };
  refresh();
  redirect(`${moduleLink.href}/${data.id}`);
}

export async function renameWhiteboard(id: string, _state: Result, form: FormData): Promise<Result> {
  const context = await whiteboardContext();
  if (!context?.manage || !isWhiteboardId(id)) return { error: denied };
  const title = whiteboardTitle(form.get("title"));
  if (!title) return { error: titleError };
  const { data, error } = await context.supabase.from("whiteboard").update({ title })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el título." };
  refresh(id);
  return {};
}

export async function setWhiteboardArchived(id: string, archived: boolean): Promise<Result> {
  const context = await whiteboardContext();
  if (!context?.manage || !isWhiteboardId(id) || typeof archived !== "boolean") return { error: denied };
  const { data, error } = await context.supabase.from("whiteboard")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el estado de la pizarra." };
  refresh(id);
  return {};
}

export async function deleteWhiteboard(id: string): Promise<Result> {
  const context = await whiteboardContext();
  if (!context?.manage || !isWhiteboardId(id)) return { error: denied };
  const { data, error } = await context.supabase.from("whiteboard").delete()
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo borrar la pizarra." };
  refresh();
  return {};
}

export async function saveWhiteboardScene(id: string, expected: number, raw: unknown): Promise<SaveResult> {
  const context = await whiteboardContext();
  if (!context?.draw || !isWhiteboardId(id) || !isExpectedVersion(expected)) return { error: denied };
  let scene;
  try {
    scene = sanitizeScene(raw);
  } catch (error) {
    if (error instanceof SceneError && error.reason === "too_large") return { tooLarge: true };
    return { error: "La pizarra no tiene un formato válido." };
  }
  const { data, error } = await context.supabase.rpc("save_whiteboard", {
    p_id: id, p_expected_version: expected, p_scene: scene as unknown as Json,
  });
  if (error?.code === "40001") return { conflict: true };
  // 23514: el check de la base (forma o 5 MB medidos por Postgres).
  if (error?.code === "23514") return { tooLarge: true };
  if (error?.code === "42501") return { error: denied };
  if (error || typeof data !== "number") return { error: "No se pudo guardar la pizarra." };
  return { version: data };
}
