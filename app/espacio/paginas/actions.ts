"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseTemplate, validatePage, validatePageCompany } from "@/lib/pages/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/paginas";
const NO_PERMISSION = "No se pudo guardar. Puede que no tengas permiso sobre esa página o empresa.";

function back(params: Record<string, string>): never {
  redirect(`${PATH}?${new URLSearchParams(params).toString()}`);
}

function fields(formData: FormData): Record<string, unknown> {
  return Object.fromEntries(formData.entries());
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

export async function createPage(formData: FormData) {
  const { supabase, workspaceId } = await session();
  const input = fields(formData);
  const plantilla = parseTemplate(input.plantilla);
  const retry: Record<string, string> = plantilla ? { nuevo: "1", plantilla } : { nuevo: "1" };
  const v = validatePage(input);
  if (!v.ok) back({ ...retry, error: v.error });
  const company = validatePageCompany(input);
  if (!company.ok) back({ ...retry, error: company.error });
  const { data, error } = await supabase
    .from("page")
    .insert({ workspace_id: workspaceId, ...v.value, company_id: company.value })
    .select("id")
    .single();
  if (error || !data) back({ ...retry, error: NO_PERMISSION });
  revalidatePath(PATH);
  back({ ok: "guardada", editar: data.id });
}

// Edita título, texto y etiquetas. La empresa no cambia al editar (como en E1).
export async function updatePage(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const v = validatePage(fields(formData));
  if (!v.ok) back({ editar: id, error: v.error });
  const { supabase } = await session();
  const { data, error } = await supabase.from("page").update(v.value).eq("id", id).select("id");
  if (error || !data?.length) back({ editar: id, error: NO_PERMISSION });
  revalidatePath(PATH);
  back({ ok: "guardada", editar: id });
}

async function setArchived(formData: FormData, archived: boolean) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const { supabase } = await session();
  const { data, error } = await supabase
    .from("page")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) back({ editar: id, error: NO_PERMISSION });
  revalidatePath(PATH);
  back({ ok: archived ? "archivada" : "restaurada", editar: id });
}

export async function archivePage(formData: FormData) {
  await setArchived(formData, true);
}

export async function unarchivePage(formData: FormData) {
  await setArchived(formData, false);
}
