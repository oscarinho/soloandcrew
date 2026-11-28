"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { documentContext } from "@/lib/documentos/context";
import { documentTemplates, isDocumentTemplate } from "@/lib/documentos/templates";
import { documentTags, isDocumentId, validDocumentContent, validDocumentTitle } from "@/lib/documentos/validation";
import { moduleLink } from "@/lib/modules/documentos";
import type { Json } from "@/lib/supabase/types";

type Result = { error?: string };
type SaveResult = { version: number } | { conflict: true } | { error: string };
const denied = "No tienes permiso para hacer este cambio.";

function refresh(id?: string) {
  revalidatePath(moduleLink.href);
  if (id) revalidatePath(`${moduleLink.href}/${id}`);
}

export async function createDocument(parentId: string | null, _state: Result, form: FormData): Promise<Result> {
  const context = await documentContext();
  if (!context?.edit || (parentId === null ? !context.manage : !isDocumentId(parentId))) return { error: denied };
  const selection = form.get("template");
  if (selection && !isDocumentTemplate(selection)) return { error: "No se reconoce la plantilla." };
  const template = isDocumentTemplate(selection) ? documentTemplates[selection] : null;
  const { supabase, workspaceId } = context;
  const siblings = supabase.from("doc").select("position").eq("workspace_id", workspaceId);
  const { data, error } = await (parentId ? siblings.eq("parent_id", parentId) : siblings.is("parent_id", null))
    .order("position", { ascending: false }).limit(1).maybeSingle();
  if (error) return { error: "No se pudo consultar el orden de los documentos." };

  const result = await supabase.from("doc").insert({
    workspace_id: workspaceId, parent_id: parentId, title: template?.title ?? "",
    content: template ? template.blocks : [], position: (data?.position ?? 0) + 1000,
  }).select("id").single();
  if (result.error) {
    return { error: result.error.code === "23514" ? "El árbol admite hasta ocho niveles." : "No se pudo crear el documento." };
  }
  refresh();
  redirect(`${moduleLink.href}/${result.data.id}`);
}

export async function saveDocument(id: string, expected: number, title: string, content: Json): Promise<SaveResult> {
  const context = await documentContext();
  if (!context?.edit || !isDocumentId(id)) return { error: denied };
  if (!Number.isInteger(expected) || expected < 1 || typeof title !== "string" ||
      !validDocumentTitle(title) || !validDocumentContent(content)) {
    return { error: "Revisa el título. El contenido admite hasta 2 MiB." };
  }
  const { data: row, error: readError } = await context.supabase.from("doc").select("id")
    .eq("workspace_id", context.workspaceId).eq("id", id).maybeSingle();
  if (readError || !row) return { error: "Documento no disponible." };
  const { data, error } = await context.supabase.rpc("save_doc", {
    p_id: id, p_expected_version: expected, p_title: title, p_content: content,
  });
  if (error?.code === "40001") return { conflict: true };
  if (error) return { error: "No se pudo guardar el documento." };
  return { version: data };
}

export async function updateDocumentInfo(id: string, form: FormData): Promise<Result> {
  const context = await documentContext();
  if (!context?.edit || !isDocumentId(id)) return { error: denied };
  const icon = String(form.get("icon") ?? "").trim();
  const tags = documentTags(String(form.get("tags") ?? ""));
  if (!tags || Array.from(icon).length > 8 || /\p{Cc}/u.test(icon)) return { error: "Revisa el icono y las etiquetas." };
  const { data, error } = await context.supabase.from("doc").update({ icon: icon || null, tags })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudieron guardar el icono y las etiquetas." };
  refresh(id);
  return {};
}

export async function archiveDocument(id: string, archived: boolean): Promise<Result> {
  const context = await documentContext();
  if (!context?.edit || !isDocumentId(id) || typeof archived !== "boolean") return { error: denied };
  const { data, error } = await context.supabase.from("doc").update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el estado del documento." };
  refresh(id);
  return {};
}

export async function deleteDocument(id: string): Promise<Result> {
  const context = await documentContext();
  if (!context?.manage || !isDocumentId(id)) return { error: denied };
  const { data, error } = await context.supabase.from("doc").delete().eq("workspace_id", context.workspaceId)
    .eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo borrar el documento." };
  refresh();
  redirect(moduleLink.href);
}
