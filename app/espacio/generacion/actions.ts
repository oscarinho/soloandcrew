"use server";

import { revalidatePath } from "next/cache";
import { normalizeBaseUrl } from "@/lib/generacion/base-url";
import { getGenerationContext } from "@/lib/generacion/context";
import { validGenerationTitle } from "@/lib/generacion/input";
import { moduleLink } from "@/lib/modules/generacion";

type ActionResult = { error?: string; message?: string };

const provider = "openai_compatible";
const noKeyPermission = { error: "Solo la persona dueña puede administrar la clave." };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function saveGenerationKey(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const context = await getGenerationContext();
  if (context.status !== "ready" || !context.owner) return noKeyPermission;
  const key = form.get("key");
  const base = form.get("baseUrl");
  if (typeof key !== "string" || typeof base !== "string") return { error: "Revisa los datos de la clave." };

  const trimmed = key.trim();
  if (Array.from(trimmed).length < 8 || Array.from(trimmed).length > 256 || /[\s\p{Cc}]/u.test(trimmed)) {
    return { error: "La clave debe tener entre 8 y 256 caracteres y no contener espacios." };
  }
  const url = normalizeBaseUrl(base);
  if (!url) return { error: "Elige una URL base de la lista de APIs admitidas." };

  const { error } = await context.supabase.rpc("gen_save_api_key", {
    p_workspace: context.workspaceId, p_provider: provider, p_key: trimmed, p_base_url: url,
  });
  if (error) return { error: "No se pudo guardar la clave." };
  revalidatePath(moduleLink.href);
  return { message: "Clave guardada." };
}

export async function deleteGenerationKey(): Promise<ActionResult> {
  const context = await getGenerationContext();
  if (context.status !== "ready" || !context.owner) return noKeyPermission;
  const { error } = await context.supabase.rpc("gen_delete_api_key", {
    p_workspace: context.workspaceId, p_provider: provider,
  });
  if (error) return { error: "No se pudo borrar la clave." };
  revalidatePath(moduleLink.href);
  return { message: "Clave borrada." };
}

export async function retitleGeneration(id: string, title: string): Promise<ActionResult> {
  const context = await getGenerationContext();
  if (context.status !== "ready" || !context.canGenerate) return { error: "Tu sesión no puede editar esta salida." };
  if (typeof id !== "string" || !uuid.test(id) || typeof title !== "string" || !validGenerationTitle(title)) {
    return { error: "Escribe un título de hasta 200 caracteres." };
  }
  const { data, error } = await context.supabase.rpc("gen_retitle_output", {
    p_workspace: context.workspaceId, p_id: id, p_title: title.trim(),
  });
  if (error || !data) return { error: "No se pudo guardar el título." };
  revalidatePath(moduleLink.href);
  return { message: "Título guardado." };
}
