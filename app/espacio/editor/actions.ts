"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MEDIA_BUCKET, validateMediaFile } from "@/lib/biblioteca/mime";
import { mediaStoragePath, sanitizeFileName } from "@/lib/biblioteca/names";
import { DESIGN_BUCKET } from "@/lib/editor/assets";
import { editorContext } from "@/lib/editor/context";
import { exportFileName, exportMime, isExportFormat, type ExportFormat } from "@/lib/editor/export";
import { isMissingTable, listGeneratedImages, listLibraryImages, type ImportList } from "@/lib/editor/import";
import { isPreset, resolveSize } from "@/lib/editor/presets";
import {
  cleanName, DESIGN_TITLE_MAX, DocumentError, emptyDocument, isExpectedVersion, isUuid, sanitizeDocument,
  TEMPLATE_NAME_MAX, type DesignDocument,
} from "@/lib/editor/schema";
import { moduleLink } from "@/lib/modules/editor";
import type { Json } from "@/lib/supabase/types";

const denied = "No tienes permiso para hacer este cambio.";
const titleError = `Escribe un título de hasta ${DESIGN_TITLE_MAX} caracteres.`;
export type Result = { error?: string };
export type SaveResult = { version?: number; conflict?: boolean; tooLarge?: boolean; error?: string };

function refresh(id?: string) {
  revalidatePath(moduleLink.href);
  if (id) revalidatePath(`${moduleLink.href}/${id}`);
}

function parseDocument(raw: unknown): { doc?: DesignDocument; tooLarge?: boolean; error?: string } {
  try {
    return { doc: sanitizeDocument(raw) };
  } catch (error) {
    if (error instanceof DocumentError && error.reason === "too_large") return { tooLarge: true };
    if (error instanceof DocumentError && error.reason === "image_too_large") {
      return { error: "Hay una imagen incrustada de más de 200 KB. Súbela con «Subir imagen»." };
    }
    return { error: "El diseño no tiene un formato válido." };
  }
}

export async function createDesign(_state: Result, form: FormData): Promise<Result> {
  const context = await editorContext();
  if (!context?.manage) return { error: denied };
  const title = cleanName(form.get("title"), DESIGN_TITLE_MAX);
  if (!title) return { error: titleError };
  const preset = form.get("preset");
  const size = resolveSize(preset, form.get("width"), form.get("height"));
  if (!isPreset(preset) || !size) return { error: "Elige un formato o un tamaño entre 1 y 4096 px." };
  const document = emptyDocument(preset, size);
  const { data, error } = await context.supabase.from("design").insert({
    workspace_id: context.workspaceId, title, preset, width: size.width, height: size.height, document,
  }).select("id").single();
  if (error) return { error: "No se pudo crear el diseño." };
  refresh();
  redirect(`${moduleLink.href}/${data.id}`);
}

export async function renameDesign(id: string, _state: Result, form: FormData): Promise<Result> {
  const context = await editorContext();
  if (!context?.manage || !isUuid(id)) return { error: denied };
  const title = cleanName(form.get("title"), DESIGN_TITLE_MAX);
  if (!title) return { error: titleError };
  const { data, error } = await context.supabase.from("design").update({ title })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el título." };
  refresh(id);
  return {};
}

export async function setDesignArchived(id: string, archived: boolean): Promise<Result> {
  const context = await editorContext();
  if (!context?.manage || !isUuid(id) || typeof archived !== "boolean") return { error: denied };
  const { data, error } = await context.supabase.from("design")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("workspace_id", context.workspaceId).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el estado del diseño." };
  refresh(id);
  return {};
}

export async function saveDesignDocument(id: string, expected: number, title: string, raw: unknown): Promise<SaveResult> {
  const context = await editorContext();
  if (!context?.edit || !isUuid(id) || !isExpectedVersion(expected)) return { error: denied };
  const name = cleanName(title, DESIGN_TITLE_MAX);
  if (!name) return { error: titleError };
  const parsed = parseDocument(raw);
  if (!parsed.doc) return { tooLarge: parsed.tooLarge, error: parsed.error };
  const { data, error } = await context.supabase.rpc("save_design", {
    p_id: id, p_expected_version: expected, p_title: name, p_document: parsed.doc as unknown as Json,
  });
  if (error?.code === "40001") return { conflict: true };
  // 23514: el check de la base (forma o 5 MB medidos por Postgres).
  if (error?.code === "23514") return { tooLarge: true };
  if (error?.code === "42501") return { error: denied };
  if (error || typeof data !== "number") return { error: "No se pudo guardar el diseño." };
  return { version: data };
}

export type TemplateSummary = { id: string; name: string; width: number; height: number };

export async function listTemplates(): Promise<{ templates?: TemplateSummary[]; error?: string }> {
  const context = await editorContext();
  if (!context?.manage) return { error: denied };
  const { data, error } = await context.supabase.from("design_template").select("id, name, width, height")
    .eq("workspace_id", context.workspaceId).order("created_at", { ascending: false }).limit(100);
  if (error) return { error: "No se pudieron cargar las plantillas." };
  return { templates: data };
}

export async function saveTemplate(designId: string, name: string, raw: unknown): Promise<Result> {
  const context = await editorContext();
  if (!context?.manage || !isUuid(designId)) return { error: denied };
  const clean = cleanName(name, TEMPLATE_NAME_MAX);
  if (!clean) return { error: `Escribe un nombre de hasta ${TEMPLATE_NAME_MAX} caracteres.` };
  const parsed = parseDocument(raw);
  if (!parsed.doc) return { error: parsed.tooLarge ? "La plantilla supera 5 MB." : parsed.error };
  const { data: design } = await context.supabase.from("design").select("preset")
    .eq("workspace_id", context.workspaceId).eq("id", designId).maybeSingle();
  if (!design) return { error: denied };
  const { error } = await context.supabase.from("design_template").insert({
    workspace_id: context.workspaceId, name: clean, preset: design.preset,
    width: parsed.doc.width, height: parsed.doc.height, document: parsed.doc as unknown as NonNullable<Json>,
  });
  return error ? { error: "No se pudo guardar la plantilla." } : {};
}

export async function loadTemplate(templateId: string): Promise<{ document?: DesignDocument; error?: string }> {
  const context = await editorContext();
  if (!context?.manage || !isUuid(templateId)) return { error: denied };
  const { data, error } = await context.supabase.from("design_template").select("document")
    .eq("workspace_id", context.workspaceId).eq("id", templateId).maybeSingle();
  if (error || !data) return { error: "No se pudo cargar la plantilla." };
  const parsed = parseDocument(data.document);
  return parsed.doc ? { document: parsed.doc } : { error: "La plantilla no tiene un formato válido." };
}

export async function listImportable(source: "library" | "generated"): Promise<ImportList & { error?: string }> {
  const context = await editorContext();
  if (!context?.edit) return { available: false, items: [], error: denied };
  return source === "library" ? listLibraryImages(context) : listGeneratedImages(context);
}

export type ExportTarget = { bucket: string; path: string; assetId?: string; fileName?: string; error?: string };

// Paso 1: decide dónde se sube la exportación. Owner y employee: a la Biblioteca (media_asset).
// Contractor, o si no existe media_asset en este entorno: al bucket design-assets del diseño.
export async function startExport(designId: string, format: ExportFormat): Promise<ExportTarget> {
  const context = await editorContext();
  if (!context?.edit || !isUuid(designId) || !isExportFormat(format)) return { bucket: "", path: "", error: denied };
  const { data: design } = await context.supabase.from("design").select("title")
    .eq("workspace_id", context.workspaceId).eq("id", designId).maybeSingle();
  if (!design) return { bucket: "", path: "", error: denied };

  if (context.manage) {
    const probe = await context.supabase.from("media_asset").select("id").limit(0);
    if (!probe.error) {
      const assetId = crypto.randomUUID();
      const fileName = sanitizeFileName(exportFileName(design.title, format));
      return { bucket: MEDIA_BUCKET, path: mediaStoragePath(context.workspaceId, assetId, fileName), assetId, fileName };
    }
    if (!isMissingTable(probe.error.code)) return { bucket: "", path: "", error: "No se pudo consultar la Biblioteca." };
  }
  // Contractor (la RLS de media_asset solo deja escribir a owner y employee) o entorno sin X1.
  return { bucket: DESIGN_BUCKET, path: `${context.workspaceId}/${designId}/export-${crypto.randomUUID()}.${format}` };
}

// Paso 2: tras subir el archivo a media-library, registra la ficha con origin = 'imported'.
export async function finishExport(input: {
  designId: string; assetId: string; fileName: string; format: ExportFormat; size: number;
}): Promise<Result> {
  const context = await editorContext();
  if (!context?.manage || !input || !isUuid(input.designId) || !isUuid(input.assetId)
    || typeof input.fileName !== "string" || !isExportFormat(input.format)) return { error: denied };
  const mime = exportMime(input.format);
  const validation = validateMediaFile({ type: mime, size: input.size });
  if (validation.error) return { error: validation.error };
  const { data: design } = await context.supabase.from("design").select("title, width, height")
    .eq("workspace_id", context.workspaceId).eq("id", input.designId).maybeSingle();
  if (!design) return { error: denied };
  const fileName = sanitizeFileName(input.fileName);
  const { error } = await context.supabase.from("media_asset").insert({
    id: input.assetId, workspace_id: context.workspaceId, kind: validation.kind, origin: "imported",
    title: design.title.slice(0, 200), file_name: fileName,
    storage_path: mediaStoragePath(context.workspaceId, input.assetId, fileName),
    mime_type: mime, size_bytes: input.size, width: design.width, height: design.height,
    generation_meta: { source: "editor", design_id: input.designId },
  });
  if (error) return { error: "No se pudo registrar la exportación en la Biblioteca." };
  revalidatePath("/espacio/biblioteca");
  return {};
}
