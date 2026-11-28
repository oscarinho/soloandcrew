"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMediaContext } from "@/lib/biblioteca/context";
import { validateMediaMetadata } from "@/lib/biblioteca/metadata";
import { MEDIA_BUCKET, validateMediaFile } from "@/lib/biblioteca/mime";
import { isMediaId, mediaStoragePath, sanitizeFileName } from "@/lib/biblioteca/names";
import { moduleLink } from "@/lib/modules/biblioteca";

type WriteResult = { error?: string; message?: string };

const noWrite = { error: "Tu sesión no tiene permiso para modificar la biblioteca." };

export async function registerUpload(
  input: { id: string; workspaceId: string; fileName: string; mimeType: string; size: number },
): Promise<{ error?: string; keepObject?: boolean }> {
  const context = await getMediaContext();
  if (!context?.canWrite || !input || input.workspaceId !== context.workspaceId) return noWrite;
  if (typeof input.id !== "string" || !isMediaId(input.id) ||
      typeof input.fileName !== "string" || typeof input.mimeType !== "string") {
    return { error: "Los datos de la subida no son válidos." };
  }

  const validation = validateMediaFile({ type: input.mimeType, size: input.size });
  if (validation.error) return { error: validation.error };

  const fileName = sanitizeFileName(input.fileName);
  const storagePath = mediaStoragePath(context.workspaceId, input.id, fileName);
  const result = await context.supabase.from("media_asset").insert({
    id: input.id,
    workspace_id: context.workspaceId,
    kind: validation.kind,
    title: fileName,
    file_name: fileName,
    storage_path: storagePath,
    mime_type: input.mimeType,
    size_bytes: input.size,
  });
  if (!result.error) return {};

  // Una respuesta perdida puede ocultar un insert que sí se confirmó.
  if (result.status === 0 || result.status >= 500 || result.error.code === "23505") {
    const existing = await context.supabase.from("media_asset").select("id")
      .eq("workspace_id", context.workspaceId).eq("storage_path", storagePath).maybeSingle();
    if (existing.data?.id === input.id) return {};
    if (existing.error || result.status === 0 || result.status >= 500) {
      return { error: "No se pudo confirmar el registro del archivo.", keepObject: true };
    }
  }
  return { error: "No se pudo registrar el archivo en la biblioteca." };
}

export async function editMedia(
  id: string, originalTags: string, _previous: WriteResult, form: FormData,
): Promise<WriteResult> {
  if (!isMediaId(id)) return { error: "El medio no existe." };
  const context = await getMediaContext();
  if (!context?.canWrite) return noWrite;

  const submittedTags = String(form.get("tags") ?? "");
  const tagsChanged = submittedTags !== originalTags;
  const parsed = validateMediaMetadata({
    title: String(form.get("title") ?? ""),
    description: String(form.get("description") ?? ""),
    tags: tagsChanged ? submittedTags : "",
  });
  if (parsed.error) return { error: parsed.error };

  const { title, description } = parsed.metadata;
  const changes = tagsChanged ? parsed.metadata : { title, description };
  const { data, error } = await context.supabase.from("media_asset").update(changes)
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudieron guardar los cambios." };
  revalidatePath(moduleLink.href);
  revalidatePath(`${moduleLink.href}/${id}`);
  return { message: "Cambios guardados." };
}

export async function setMediaArchived(id: string, archived: boolean): Promise<WriteResult> {
  if (!isMediaId(id) || typeof archived !== "boolean") return { error: "Petición no válida." };
  const context = await getMediaContext();
  if (!context?.canWrite) return noWrite;

  const { data, error } = await context.supabase.from("media_asset")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el estado del archivo." };
  revalidatePath(moduleLink.href);
  revalidatePath(`${moduleLink.href}/${id}`);
  return { message: archived ? "Archivo archivado." : "Archivo desarchivado." };
}

export async function deleteMedia(id: string): Promise<WriteResult> {
  if (!isMediaId(id)) return { error: "El medio no existe." };
  const context = await getMediaContext();
  if (!context?.canWrite) return noWrite;

  const { supabase, workspaceId } = context;
  const { data: asset, error: readError } = await supabase.from("media_asset").select("storage_path")
    .eq("workspace_id", workspaceId).eq("id", id).maybeSingle();
  if (readError) return { error: "No se pudo consultar el archivo." };

  if (asset) {
    const { error: storageError } = await supabase.storage.from(MEDIA_BUCKET).remove([asset.storage_path]);
    if (storageError) return { error: "No se pudo borrar el archivo de Storage. Vuelve a intentarlo." };

    const { data, error } = await supabase.from("media_asset").delete()
      .eq("workspace_id", workspaceId).eq("id", id).eq("storage_path", asset.storage_path)
      .select("id").maybeSingle();
    if (error || !data) return { error: "No se pudo borrar la ficha del archivo. Vuelve a intentarlo." };
  }

  revalidatePath(moduleLink.href);
  redirect(moduleLink.href);
}
