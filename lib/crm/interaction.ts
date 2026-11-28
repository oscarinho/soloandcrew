// Registrar conversación (C4). Función pura: valida el formulario y devuelve los
// argumentos de la RPC public.log_interaction. La RPC vuelve a validar y la RLS decide.
import { isIsoDate } from "@/lib/dates";
import { parseUuid, type Validation } from "@/lib/profile";
import { NAME_MAX, parseStage, TEXT_MAX, type Stage } from "./validation";

export const EVIDENCE_TYPES = ["observed", "self_reported", "measured"] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const EVIDENCE_LABEL: Record<EvidenceType, string> = {
  observed: "Observado",
  self_reported: "Lo dijo el contacto",
  measured: "Medido",
};

// Argumentos de la RPC. Los opcionales ausentes no se envían.
export type LogInteractionArgs = {
  p_contact: string;
  p_summary: string;
  p_outcome: string;
  p_evidence: EvidenceType;
  p_opportunity?: string;
  p_stage?: Stage;
  p_complete_task?: string;
  p_next_title?: string;
  p_next_due?: string;
};

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

function optionalId(raw: unknown, error: string): Validation<string | null> {
  const value = text(raw);
  if (!value) return { ok: true, value: null };
  const id = parseUuid(value);
  return id ? { ok: true, value: id } : { ok: false, error };
}

export function parseEvidence(raw: unknown): EvidenceType | null {
  const value = text(raw);
  return (EVIDENCE_TYPES as readonly string[]).includes(value) ? (value as EvidenceType) : null;
}

export function validateLogInteraction(input: Record<string, unknown>): Validation<LogInteractionArgs> {
  const contact = parseUuid(text(input.contact_id));
  if (!contact) return { ok: false, error: "Contacto no válido." };

  const summary = text(input.summary);
  if (!summary) return { ok: false, error: "Cuenta de qué hablaron." };
  if (summary.length > TEXT_MAX) return { ok: false, error: `El resumen admite hasta ${TEXT_MAX} caracteres.` };

  const outcome = text(input.outcome);
  if (outcome.length > TEXT_MAX) return { ok: false, error: `El resultado admite hasta ${TEXT_MAX} caracteres.` };

  const rawEvidence = text(input.evidence_type);
  const evidence = rawEvidence ? parseEvidence(rawEvidence) : "observed";
  if (!evidence) return { ok: false, error: "Tipo de evidencia no válido." };

  const opportunity = optionalId(input.opportunity_id, "Oportunidad no válida.");
  if (!opportunity.ok) return opportunity;

  const rawStage = text(input.stage);
  const stage = rawStage ? parseStage(rawStage) : null;
  if (rawStage && !stage) return { ok: false, error: "Elige una etapa válida." };
  if (stage && !opportunity.value) return { ok: false, error: "Elige la oportunidad para cambiar su etapa." };
  if (stage === "perdida" && !outcome) {
    return { ok: false, error: "Indica el resultado: es el motivo para marcarla como perdida." };
  }

  const complete = optionalId(input.complete_task_id, "Seguimiento no válido.");
  if (!complete.ok) return complete;

  const nextTitle = text(input.next_title);
  if (nextTitle.length > NAME_MAX) {
    return { ok: false, error: `El siguiente paso admite hasta ${NAME_MAX} caracteres.` };
  }
  const nextDue = text(input.next_due);
  if (nextDue && !isIsoDate(nextDue)) return { ok: false, error: "La fecha del siguiente paso no es válida." };
  if (nextDue && !nextTitle) return { ok: false, error: "Escribe el siguiente paso para esa fecha." };

  return {
    ok: true,
    value: {
      p_contact: contact,
      p_summary: summary,
      p_outcome: outcome,
      p_evidence: evidence,
      ...(opportunity.value ? { p_opportunity: opportunity.value } : {}),
      ...(stage ? { p_stage: stage } : {}),
      ...(complete.value ? { p_complete_task: complete.value } : {}),
      ...(nextTitle ? { p_next_title: nextTitle } : {}),
      ...(nextDue ? { p_next_due: nextDue } : {}),
    },
  };
}
