"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { validateCompany, validateContact, validateOpportunity, validateStageChange } from "@/lib/crm/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

type Tab = "contactos" | "empresas" | "oportunidades";

const NO_PERMISSION = "No se pudo guardar. Puede que no tengas permiso sobre esa empresa o contacto.";

function back(tab: Tab, params: Record<string, string>): never {
  redirect(`/espacio/personas?${new URLSearchParams({ tab, ...params }).toString()}`);
}

function backToContact(id: string, params: Record<string, string>): never {
  redirect(`/espacio/personas/${id}?${new URLSearchParams(params).toString()}`);
}

function fields(formData: FormData): Record<string, unknown> {
  return Object.fromEntries(formData.entries());
}

// Sesión del usuario y su workspace (RLS: solo membresías activas).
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
  revalidatePath("/espacio/personas", "layout");
}

// Empresas -------------------------------------------------------------------

export async function createCompany(formData: FormData) {
  const v = validateCompany(fields(formData));
  if (!v.ok) back("empresas", { nuevo: "1", error: v.error });
  const { supabase, workspaceId } = await session("/espacio/personas?tab=empresas");
  const { error } = await supabase.from("company").insert({ workspace_id: workspaceId, ...v.value });
  if (error) back("empresas", { error: "No se pudo crear la empresa. Solo el dueño o un empleado pueden crearla." });
  done();
  back("empresas", { ok: "empresa" });
}

export async function updateCompany(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back("empresas", { error: "Solicitud inválida." });
  const v = validateCompany(fields(formData));
  if (!v.ok) back("empresas", { editar: id, error: v.error });
  const { supabase } = await session("/espacio/personas?tab=empresas");
  const { data, error } = await supabase.from("company").update(v.value).eq("id", id).select("id");
  if (error || !data?.length) back("empresas", { error: NO_PERMISSION });
  done();
  back("empresas", { ok: "empresa" });
}

// Contactos ------------------------------------------------------------------

export async function createContact(formData: FormData) {
  const v = validateContact(fields(formData));
  if (!v.ok) back("contactos", { nuevo: "1", error: v.error });
  const { supabase, workspaceId } = await session("/espacio/personas");
  const { data, error } = await supabase
    .from("contact")
    .insert({ workspace_id: workspaceId, ...v.value })
    .select("id")
    .single();
  if (error || !data) back("contactos", { nuevo: "1", error: NO_PERMISSION });
  done();
  backToContact(data.id, { ok: "contacto" });
}

export async function updateContact(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back("contactos", { error: "Solicitud inválida." });
  const v = validateContact(fields(formData));
  if (!v.ok) backToContact(id, { error: v.error });
  const { supabase } = await session(`/espacio/personas/${id}`);
  const { data, error } = await supabase.from("contact").update(v.value).eq("id", id).select("id");
  if (error || !data?.length) backToContact(id, { error: NO_PERMISSION });
  done();
  backToContact(id, { ok: "contacto" });
}

// Oportunidades --------------------------------------------------------------

export async function createOpportunity(formData: FormData) {
  const v = validateOpportunity(fields(formData));
  if (!v.ok) back("oportunidades", { nuevo: "1", error: v.error });
  const { supabase, workspaceId } = await session("/espacio/personas?tab=oportunidades");
  const { error } = await supabase.from("opportunity").insert({ workspace_id: workspaceId, ...v.value });
  if (error) back("oportunidades", { nuevo: "1", error: NO_PERMISSION });
  done();
  back("oportunidades", { ok: "oportunidad" });
}

export async function updateOpportunity(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back("oportunidades", { error: "Solicitud inválida." });
  const v = validateOpportunity(fields(formData));
  if (!v.ok) back("oportunidades", { editar: id, error: v.error });
  const { supabase } = await session("/espacio/personas?tab=oportunidades");
  const { data, error } = await supabase.from("opportunity").update(v.value).eq("id", id).select("id");
  if (error || !data?.length) back("oportunidades", { editar: id, error: NO_PERMISSION });
  done();
  back("oportunidades", { ok: "oportunidad" });
}

// Cambio de etapa desde las columnas. Pasar a Perdida exige motivo.
export async function changeStage(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back("oportunidades", { error: "Solicitud inválida." });
  const v = validateStageChange(formData.get("stage"), formData.get("lost_reason"));
  if (!v.ok) back("oportunidades", { error: v.error });
  const { supabase } = await session("/espacio/personas?tab=oportunidades");
  const { data, error } = await supabase.from("opportunity").update(v.value).eq("id", id).select("id");
  if (error || !data?.length) back("oportunidades", { error: NO_PERMISSION });
  done();
  back("oportunidades", { ok: "etapa" });
}
