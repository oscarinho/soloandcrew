import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import type { Validation } from "@/lib/profile";

const interaction = z.object({
  summary: z.string().trim().min(1).max(2000),
  next_step: z.string().trim().max(200),
  next_due_on: z.string().refine(isIsoDate).optional(),
}).strict();

export type InteractionDraft = z.infer<typeof interaction>;

export function parseInteraction(json: string): Validation<InteractionDraft> {
  try {
    const parsed = interaction.safeParse(JSON.parse(json));
    if (!parsed.success) {
      return { ok: false, error: "Usa summary (hasta 2000 caracteres), next_step (hasta 200) y, si aplica, next_due_on (AAAA-MM-DD)." };
    }
    if (parsed.data.next_due_on && !parsed.data.next_step) {
      return { ok: false, error: "Escribe el siguiente paso para esa fecha." };
    }
    return { ok: true, value: parsed.data };
  } catch {
    return { ok: false, error: "El JSON no es válido." };
  }
}
