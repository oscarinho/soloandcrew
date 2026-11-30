"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { parsePiece, type MarkdownPiece } from "@/lib/byoai/formats/markdown-piece";
import { buildDraftPrompt, cleanDraft } from "@/lib/content/prompt";
import { BODY_MAX, charCount, parseChannel, validateContent, validateContentCompany, validatePublishedUrl, type Channel } from "@/lib/content/validation";
import { getGenerationContext } from "@/lib/generacion/context";
import { generationError, generationInputs, isKeyProvider } from "@/lib/generacion/input";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/contenido";
const NO_PERMISSION = "No se pudo guardar. Puede que no tengas permiso sobre esa pieza o empresa.";
const NO_DRAFT_PERMISSION = "Tu sesión no tiene permiso para generar borradores.";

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

type PieceSession = Awaited<ReturnType<typeof session>>;

function preparePiece(input: Record<string, unknown>, timezone: PieceSession["timezone"]) {
  const fields = validateContent(input, timezone);
  if (!fields.ok) return fields;
  const company = validateContentCompany(input);
  if (!company.ok) return company;
  return { ok: true, value: { ...fields.value, company_id: company.value } } as const;
}

async function insertPiece(
  { supabase, workspaceId }: PieceSession,
  piece: Extract<ReturnType<typeof preparePiece>, { ok: true }>["value"],
) {
  return supabase.from("content_piece")
    .insert({ workspace_id: workspaceId, ...piece }).select("id").single();
}

export async function createPiece(formData: FormData) {
  const context = await session();
  const piece = preparePiece(fields(formData), context.timezone);
  if (!piece.ok) back({ nuevo: "1", error: piece.error });
  const { data, error } = await insertPiece(context, piece.value);
  if (error || !data) back({ nuevo: "1", error: NO_PERMISSION });
  done();
  back({ ok: "guardada", editar: data.id });
}

const BYO_CHANNELS = new Map<string, Channel>([
  ["linkedin", "linkedin"], ["carrusel", "otro"], ["newsletter", "newsletter"],
]);

export async function importPieceFromAi(
  pasted: string,
  mode: ByoaiMode,
  templateId: string,
  companyId?: string,
): Promise<ByoaiResult<MarkdownPiece>> {
  const channel = BYO_CHANNELS.get(templateId);
  if (!channel || (mode !== "preview" && mode !== "confirm")) return byoaiError("Solicitud inválida.");
  const block = extractBlock(pasted, "markdown");
  if (!block.ok) return byoaiError(block.error);
  const parsed = parsePiece(block.value);
  if (!parsed.ok) return byoaiError(parsed.error);

  const context = await session();
  const piece = preparePiece({ ...parsed.value, channel, status: "idea", company_id: companyId }, context.timezone);
  if (!piece.ok) return byoaiError(piece.error);
  if (mode === "preview") return { stage: "preview", data: parsed.value };

  const { data, error } = await insertPiece(context, piece.value);
  if (error?.code === "42501") return byoaiError("No tienes permiso para crear esta pieza.");
  if (error || !data) return byoaiError("No se pudo guardar la pieza.");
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

export async function generateDraft(pieceId: string, provider: string, model: string, notes = "") {
  const id = parseUuid(pieceId);
  if (!id || !isKeyProvider(provider) || typeof notes !== "string") {
    return { error: generationError("invalid_request") };
  }

  try {
    const context = await getGenerationContext();
    if (context.status !== "ready" || !context.canGenerate) return { error: NO_DRAFT_PERMISSION };
    const { supabase, workspaceId } = context;
    const [piece, brand] = await Promise.all([
      supabase.from("content_piece").select("title, channel, status")
        .eq("workspace_id", workspaceId).eq("id", id).maybeSingle(),
      supabase.from("brand_kit_version").select("voice, voice_examples, avoid")
        .eq("workspace_id", workspaceId).eq("status", "aprobada")
        .order("version", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (piece.error || !piece.data || piece.data.status === "publicado") {
      return { error: "No se pudo abrir una pieza editable." };
    }
    if (brand.error) return { error: "No se pudo consultar la voz de marca." };

    const { title, channel } = piece.data;
    const prompt = buildDraftPrompt({ title, channel: parseChannel(channel) ?? "otro", notes, brandVoice: brand.data });
    const input = generationInputs({ model, prompt });
    if (!input) return { error: generationError("invalid_request") };

    const { data, error } = await supabase.rpc("gen_complete_text", {
      p_workspace: workspaceId,
      p_provider: provider,
      p_model: input.model,
      p_prompt: input.prompt,
    });
    if (error) {
      return { error: error.code === "42501" ? NO_DRAFT_PERMISSION : generationError("provider_unavailable") };
    }
    if (data && typeof data === "object" && !Array.isArray(data)) {
      if (data.error === "credential_missing") return { error: "Primero guarda una API key en Generación." };
      if (data.error) return { error: generationError(data.error) };
      if (typeof data.text === "string") {
        const text = cleanDraft(data.text);
        if (text) return { text };
      }
    }
    return { error: generationError("invalid_response") };
  } catch {
    return { error: "No se pudo generar el borrador. Vuelve a intentarlo." };
  }
}

export async function useDraft(pieceId: string, text: string, mode: "replace" | "append") {
  const id = parseUuid(pieceId);
  const draft = typeof text === "string" ? text.trim() : "";
  if (!id || !draft || draft.includes("\0") || (mode !== "replace" && mode !== "append")) {
    return { error: "Solicitud inválida." };
  }

  try {
    const context = await getGenerationContext();
    if (context.status !== "ready" || !context.canGenerate) return { error: NO_PERMISSION };
    const { supabase, workspaceId } = context;
    const { data: piece, error: readError } = await supabase.from("content_piece")
      .select("body, status, updated_at").eq("workspace_id", workspaceId).eq("id", id).maybeSingle();
    if (readError || !piece || piece.status === "publicado") return { error: NO_PERMISSION };

    const body = mode === "append" && piece.body ? `${piece.body}\n\n${draft}` : draft;
    if (charCount(body) > BODY_MAX) return { error: `El texto admite hasta ${BODY_MAX} caracteres.` };

    // La base de datos decide si un cambio de texto devuelve una pieza aprobada a revisión.
    const update = piece.status === "idea" ? { body, status: "borrador" as const } : { body };
    const { data, error } = await supabase.from("content_piece")
      .update(update).eq("workspace_id", workspaceId).eq("id", id)
      .eq("status", piece.status).eq("updated_at", piece.updated_at).select("id").maybeSingle();
    if (error) return { error: NO_PERMISSION };
    if (!data) return { error: "La pieza cambió o ya no tienes permiso. Vuelve a abrirla e inténtalo de nuevo." };
    done();
    return { ok: true };
  } catch {
    return { error: NO_PERMISSION };
  }
}
