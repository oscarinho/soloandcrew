import { getGenerationContext, type GenerationContext } from "./context";
import { generationError, generationInputs, generationProvider, generationSize, generationTitle } from "./input";
import { saveGeneratedImage } from "./library";
import type { GenKind, ProviderId } from "./providers/types";

function response(data: Record<string, unknown>, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function saveGeneratedText(
  context: GenerationContext,
  input: { model: string; prompt: string; text: string; provider: ProviderId },
) {
  const title = generationTitle(input.prompt);
  const { data, error } = await context.supabase.from("gen_output").insert({
    workspace_id: context.workspaceId,
    kind: "text",
    provider: input.provider,
    model: input.model,
    title,
    body: input.text,
    generation_meta: { prompt: input.prompt, model: input.model },
  }).select("id").single();
  if (error) return null;
  return { id: data.id, title, text: input.text };
}

export async function generate(request: Request, kind: GenKind) {
  try {
    const context = await getGenerationContext();
    if (context.status === "anonymous") return response({ error: "Inicia sesión para generar." }, 401);
    if (context.status !== "ready" || !context.canGenerate) {
      return response({ error: "Tu sesión no tiene permiso para generar." }, 403);
    }

    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) return response({ error: "Origen no permitido." }, 403);
    if (request.headers.get("content-type")?.split(";", 1)[0] !== "application/json") {
      return response({ error: "Se esperaba una solicitud JSON." }, 415);
    }

    const body: unknown = await request.json().catch(() => null);
    const input = generationInputs(body);
    const provider = generationProvider(body, kind);
    const size = generationSize(body && typeof body === "object" && "size" in body ? body.size : null);
    if (!input || !provider || (kind === "image" && !size)) {
      return response({ error: generationError("invalid_request") }, 400);
    }

    const args = {
      p_workspace: context.workspaceId,
      p_provider: provider,
      p_model: input.model,
      p_prompt: input.prompt,
    } as const;
    const result = kind === "image" && size
      ? await context.supabase.rpc("gen_complete_image", { ...args, p_size: size })
      : await context.supabase.rpc("gen_complete_text", args);
    if (result.error?.code === "42501") return response({ error: "Tu sesión no tiene permiso para generar." }, 403);
    const output = result.data;
    if (!output || typeof output !== "object" || Array.isArray(output)) {
      return response({ error: generationError("provider_unavailable") }, 502);
    }
    if (output.error) {
      const status = output.error === "invalid_request" || output.error === "unsupported_kind"
        ? 400
        : output.error === "credential_missing" ? 409 : 502;
      return response({ error: generationError(output.error) }, status);
    }

    if (kind === "text" && typeof output.text === "string") {
      const saved = await saveGeneratedText(context, { ...input, text: output.text, provider });
      if (saved) return response(saved);
      return response({ error: "El proveedor generó el texto, pero falló el guardado." }, 500);
    }

    if (kind === "image" && size && typeof output.b64 === "string" && (output.mime === "image/png" || output.mime === "image/jpeg")) {
      const saved = await saveGeneratedImage(context, { ...input, size, b64: output.b64, mime: output.mime });
      if (saved) return response(saved);
      return response({ error: "El proveedor generó la imagen, pero falló el guardado." }, 500);
    }
    return response({ error: generationError("invalid_response") }, 502);
  } catch {
    return response({ error: "No se pudo completar la solicitud." }, 500);
  }
}
