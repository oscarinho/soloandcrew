"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  draftFromApproved,
  isWorkspaceLogoPath,
  LOGOS_MAX,
  validateDraftForm,
  type ApprovedSource,
} from "@/lib/brand/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/marca";
const NO_PERMISSION = "No se pudo guardar. Puede que no tengas permiso para editar la marca.";

function back(params: Record<string, string>): never {
  redirect(`${PATH}?${new URLSearchParams(params).toString()}`);
}

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(PATH)}`);
  const { data } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = data?.[0]?.id;
  if (!workspaceId) redirect("/espacio");
  return { supabase, workspaceId };
}

type Db = Awaited<ReturnType<typeof session>>["supabase"];

async function currentDraft(supabase: Db, workspaceId: string) {
  const { data } = await supabase
    .from("brand_kit_version")
    .select("id, logo_paths")
    .eq("workspace_id", workspaceId)
    .eq("status", "borrador")
    .maybeSingle();
  return data;
}

function done(): void {
  revalidatePath(PATH);
}

// Crea el borrador copiando la última versión aprobada. La RLS solo deja a owner y employee.
export async function createDraft() {
  const { supabase, workspaceId } = await session();
  if (await currentDraft(supabase, workspaceId)) back({ editar: "1" });
  const { data: approved } = await supabase
    .from("brand_kit_version")
    .select("colors, fonts, voice, voice_examples, avoid, logo_paths")
    .eq("workspace_id", workspaceId)
    .eq("status", "aprobada")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const draft = draftFromApproved(workspaceId, (approved as ApprovedSource | null) ?? null);
  const { error } = await supabase.from("brand_kit_version").insert({ workspace_id: workspaceId, ...draft });
  // 23505: otro borrador se creó a la vez; se edita ese.
  if (error && error.code !== "23505") back({ error: NO_PERMISSION });
  done();
  back({ editar: "1" });
}

export async function saveDraft(formData: FormData) {
  const v = validateDraftForm({
    colorNames: formData.getAll("color_name"),
    colorHexes: formData.getAll("color_hex"),
    colorRemove: formData.getAll("color_remove"),
    heading: formData.get("font_heading"),
    body: formData.get("font_body"),
    voice: formData.get("voice"),
    voiceExamples: formData.get("voice_examples"),
    avoid: formData.get("avoid"),
  });
  if (!v.ok) back({ editar: "1", error: v.error });
  const { supabase, workspaceId } = await session();
  const { data, error } = await supabase
    .from("brand_kit_version")
    .update(v.value)
    .eq("workspace_id", workspaceId)
    .eq("status", "borrador")
    .select("id");
  if (error || !data?.length) back({ editar: "1", error: NO_PERMISSION });
  done();
  back({ editar: "1", ok: "borrador" });
}

// La llama la subida del navegador después de subir el archivo a Storage con la
// sesión del usuario. Solo acepta rutas bajo la carpeta del workspace.
export async function addLogo(path: string): Promise<{ ok: boolean; error?: string }> {
  const { supabase, workspaceId } = await session();
  if (!isWorkspaceLogoPath(workspaceId, path)) return { ok: false, error: "Ruta de logo inválida." };
  const draft = await currentDraft(supabase, workspaceId);
  if (!draft) return { ok: false, error: "No hay borrador." };
  if (draft.logo_paths.includes(path)) return { ok: true };
  if (draft.logo_paths.length >= LOGOS_MAX) return { ok: false, error: `Hasta ${LOGOS_MAX} logos.` };
  const { data, error } = await supabase
    .from("brand_kit_version")
    .update({ logo_paths: [...draft.logo_paths, path] })
    .eq("id", draft.id)
    .eq("status", "borrador")
    .select("id");
  if (error || !data?.length) return { ok: false, error: NO_PERMISSION };
  done();
  return { ok: true };
}

// Quita el logo del borrador. El archivo se conserva en Storage: puede seguir
// siendo parte de una versión aprobada.
export async function removeLogo(formData: FormData) {
  const path = formData.get("path");
  const { supabase, workspaceId } = await session();
  const draft = await currentDraft(supabase, workspaceId);
  if (!draft || typeof path !== "string") back({ editar: "1", error: "Solicitud inválida." });
  const remaining: string[] = draft.logo_paths.filter((p: string) => p !== path);
  const { data, error } = await supabase
    .from("brand_kit_version")
    .update({ logo_paths: remaining })
    .eq("id", draft.id)
    .eq("status", "borrador")
    .select("id");
  if (error || !data?.length) back({ editar: "1", error: NO_PERMISSION });
  done();
  back({ editar: "1", ok: "logo" });
}

// La RPC decide quién puede aprobar (owner, o employee con delegación «brand»).
export async function approveDraft(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const { supabase } = await session();
  const { error } = await supabase.rpc("approve_brand_kit", { p_version: id });
  if (error) {
    back({
      editar: "1",
      error: error.code === "42501" ? "No tienes permiso para aprobar la marca." : "No se pudo aprobar la versión.",
    });
  }
  done();
  back({ ok: "aprobada" });
}
