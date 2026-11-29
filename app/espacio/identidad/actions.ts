"use server";

import { revalidatePath } from "next/cache";
import { getIdentityContext } from "@/lib/identidad/context";
import { IDENTITY_BUCKET, validateIdentityFile } from "@/lib/identidad/mime";
import { identityStoragePath, isIdentityId, sanitizeFileName } from "@/lib/identidad/names";
import { moduleLink } from "@/lib/modules/identidad";
import type { Enums } from "@/lib/supabase/types";

const denied = { error: "Esta sección es solo para la persona dueña." } as const;

export async function registerIdentityUpload(input: {
  id: string; workspaceId: string; ownerId: string; fileName: string; kind: Enums<"identity_kind">;
}): Promise<{ error?: string; keepObject?: boolean }> {
  const context = await getIdentityContext();
  if (!context || !input || input.workspaceId !== context.workspaceId || input.ownerId !== context.ownerId) return denied;
  if (typeof input.id !== "string" || !isIdentityId(input.id) || typeof input.fileName !== "string") {
    return { error: "Los datos de la subida no son válidos." };
  }
  const { supabase, workspaceId, ownerId } = context;
  const fileName = sanitizeFileName(input.fileName);
  const path = identityStoragePath(workspaceId, ownerId, input.id, fileName);
  const { data: object } = await supabase.storage.from(IDENTITY_BUCKET).info(path);
  if (!object) return { error: "No se pudo verificar el archivo.", keepObject: true };
  const mime = object.contentType ?? object.metadata?.mimetype;
  const size = object.size ?? object.metadata?.size;
  if (typeof mime !== "string" || typeof size !== "number") return { error: "Faltan los datos del archivo." };
  const validation = validateIdentityFile(input.kind, mime, size);
  if (validation) return { error: validation };

  const result = await supabase.from("identity_item").insert({
    id: input.id, workspace_id: workspaceId, owner_membership_id: ownerId, kind: input.kind,
    label: fileName.slice(0, 120), file_name: fileName, storage_path: path, mime_type: mime, size_bytes: size,
  });
  if (!result.error) return {};
  if (result.status === 0 || result.status >= 500 || result.error.code === "23505") {
    const existing = await supabase.from("identity_item").select("id").eq("id", input.id)
      .eq("workspace_id", workspaceId).eq("storage_path", path).maybeSingle();
    if (existing.data) return {};
    if (existing.error || result.status === 0 || result.status >= 500) {
      return { error: "No se pudo confirmar el registro del archivo.", keepObject: true };
    }
  }
  return { error: "No se pudo registrar el archivo." };
}

export async function viewIdentityItem(id: string): Promise<{ error?: string; url?: string }> {
  if (typeof id !== "string" || !isIdentityId(id)) return { error: "Archivo no disponible." };
  const context = await getIdentityContext();
  if (!context) return denied;
  const { supabase, workspaceId, ownerId } = context;

  const result = await supabase.rpc("identity_log_view", { p_item: id });
  if (result.error || !result.data.startsWith(`${workspaceId}/${ownerId}/${id}/`)) {
    return { error: "Archivo no disponible." };
  }

  const { data, error } = await supabase.storage.from(IDENTITY_BUCKET).createSignedUrl(result.data, 300);
  return error ? { error: "No se pudo abrir el archivo." } : { url: data.signedUrl };
}

export async function deleteIdentityItem(id: string): Promise<{ error?: string }> {
  if (typeof id !== "string" || !isIdentityId(id)) return { error: "Archivo no disponible." };
  const context = await getIdentityContext();
  if (!context) return denied;
  const { supabase, workspaceId, ownerId } = context;
  const { data: item, error } = await supabase.from("identity_item").select("storage_path")
    .eq("workspace_id", workspaceId).eq("owner_membership_id", ownerId).eq("id", id).maybeSingle();
  if (error) return { error: "No se pudo consultar el archivo." };
  if (item) {
    const { error: storageError } = await supabase.storage.from(IDENTITY_BUCKET).remove([item.storage_path]);
    if (storageError) return { error: "No se pudo borrar el archivo. Vuelve a intentarlo." };
    const result = await supabase.from("identity_item").delete().eq("id", id)
      .eq("workspace_id", workspaceId).eq("owner_membership_id", ownerId).eq("storage_path", item.storage_path)
      .select("id").maybeSingle();
    if (result.error || !result.data) return { error: "No se pudo borrar la ficha. Vuelve a intentarlo." };
  }
  revalidatePath(moduleLink.href);
  return {};
}

export async function setIdentityConsent(purpose: Enums<"identity_purpose">, granted: boolean) {
  if (!["avatar_visual", "voice_clone", "reference_only"].includes(purpose) || typeof granted !== "boolean") {
    return { error: "Consentimiento no válido." };
  }
  const context = await getIdentityContext();
  if (!context) return denied;

  const { error } = await context.supabase.from("identity_consent").upsert({
    workspace_id: context.workspaceId, owner_membership_id: context.ownerId,
    purpose, granted, decided_at: new Date().toISOString(),
  }, { onConflict: "owner_membership_id,purpose" });
  if (error) return { error: "No se pudo guardar el consentimiento." };
  revalidatePath(moduleLink.href);
  return {};
}
