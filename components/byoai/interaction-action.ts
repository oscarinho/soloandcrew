"use server";

import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { parseInteraction, type InteractionDraft } from "@/lib/byoai/formats/interaction";
import { NAME_MAX } from "@/lib/crm/validation";
import { createClient } from "@/lib/supabase/server";

export async function prepareInteraction(
  pasted: string, mode: ByoaiMode,
): Promise<ByoaiResult<InteractionDraft>> {
  if (mode !== "preview" && mode !== "confirm") return byoaiError("Solicitud inválida.");
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return byoaiError("Inicia sesión para revisar el resultado.");

  const block = extractBlock(pasted, "interaction_json");
  if (!block.ok) return byoaiError(block.error);
  const draft = parseInteraction(block.value);
  if (!draft.ok) return byoaiError(draft.error);
  if (draft.value.next_step.length > NAME_MAX) {
    return byoaiError(`Acorta el siguiente paso a ${NAME_MAX} caracteres para usarlo en el formulario.`);
  }

  return { stage: mode === "preview" ? "preview" : "done", data: draft.value };
}
