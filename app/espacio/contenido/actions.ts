"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { validateContent, validateContentCompany, validatePublishedUrl } from "@/lib/content/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/contenido";
const NO_PERMISSION = "No se pudo guardar. Puede que no tengas permiso sobre esa pieza o empresa.";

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
  const [{ data }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id").order("created_at").limit(1),
    supabase.from("profile").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  const workspaceId = data?.[0]?.id;
  if (!workspaceId) redirect("/espacio");
  return { supabase, workspaceId, timezone: profile?.timezone ?? null };
}

function done(): void {
  // Contenido, Calendario y Hoy muestran piezas.
  revalidatePath("/espacio", "layout");
}

export async function createPiece(formData: FormData) {
  const { supabase, workspaceId, timezone } = await session();
  const v = validateContent(fields(formData), timezone);
  if (!v.ok) back({ nuevo: "1", error: v.error });
  const company = validateContentCompany(fields(formData));
  if (!company.ok) back({ nuevo: "1", error: company.error });
  const { data, error } = await supabase
    .from("content_piece")
    .insert({ workspace_id: workspaceId, ...v.value, company_id: company.value })
    .select("id")
    .single();
  if (error || !data) back({ nuevo: "1", error: NO_PERMISSION });
  done();
  back({ ok: "guardada", editar: data.id });
}

// Edita título, texto, canal, estado (idea/borrador/revisión) y fecha. La empresa
// no cambia al editar. Si la pieza estaba aprobada y cambia el texto, la base de
// datos la devuelve a revisión.
export async function updatePiece(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const { supabase, timezone } = await session();
  const v = validateContent(fields(formData), timezone);
  if (!v.ok) back({ editar: id, error: v.error });
  // Una pieza aprobada conserva su estado salvo que cambie el texto (lo decide el trigger).
  const { data: current } = await supabase.from("content_piece").select("status").eq("id", id).maybeSingle();
  const wasApproved = current?.status === "aprobado";
  const { status, ...rest } = v.value;
  const { data, error } = await supabase
    .from("content_piece")
    .update(wasApproved ? rest : { ...rest, status })
    .eq("id", id)
    .neq("status", "publicado")
    .select("status");
  if (error || !data?.length) back({ editar: id, error: NO_PERMISSION });
  done();
  back({ ok: wasApproved && data[0].status === "revision" ? "a_revision" : "guardada", editar: id });
}

export async function sendToReview(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const { supabase } = await session();
  const { data, error } = await supabase
    .from("content_piece")
    .update({ status: "revision" })
    .eq("id", id)
    .in("status", ["idea", "borrador"])
    .select("id");
  if (error || !data?.length) back({ editar: id, error: NO_PERMISSION });
  done();
  back({ ok: "revision", editar: id });
}

export async function approvePiece(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const { supabase } = await session();
  const { error } = await supabase.rpc("approve_content_piece", { p_piece: id });
  if (error) {
    back({
      editar: id,
      error:
        error.code === "42501"
          ? "No tienes permiso para aprobar contenido."
          : error.code === "55000"
            ? "Solo se aprueba un borrador o una pieza en revisión con texto."
            : "No se pudo aprobar la pieza.",
    });
  }
  done();
  back({ ok: "aprobada", editar: id });
}

export async function markPublished(formData: FormData) {
  const id = parseUuid(formData.get("id"));
  if (!id) back({ error: "Solicitud inválida." });
  const url = validatePublishedUrl(formData.get("published_url"));
  if (!url.ok) back({ editar: id, error: url.error });
  const { supabase } = await session();
  const { data, error } = await supabase
    .from("content_piece")
    .update({ status: "publicado", published_url: url.value })
    .eq("id", id)
    .eq("status", "aprobado")
    .select("id");
  if (error || !data?.length) back({ editar: id, error: "No se pudo marcar como publicada. Debe estar aprobada." });
  done();
  back({ ok: "publicada", editar: id });
}
