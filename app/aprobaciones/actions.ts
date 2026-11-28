"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { decisionErrorMessage, parseDecision } from "@/lib/approvals/proposal";
import { createClient } from "@/lib/supabase/server";

// Aprobar o rechazar SOLO pasa por public.decide_change_proposal con la sesión
// del usuario: la función valida rol/delegación y escribe en audit_event.
// El cliente nunca escribe change_proposal ni audit_event directamente.
export async function decideProposal(formData: FormData) {
  const input = parseDecision(formData.get("proposal_id"), formData.get("decision"));
  if (!input) {
    redirect(`/aprobaciones?error=${encodeURIComponent("Solicitud inválida.")}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_change_proposal", {
    p_proposal: input.proposalId,
    p_approve: input.approve,
  });

  if (error) {
    redirect(`/aprobaciones?error=${encodeURIComponent(decisionErrorMessage(error))}`);
  }

  revalidatePath("/aprobaciones");
  redirect(`/aprobaciones?ok=${input.approve ? "approved" : "rejected"}`);
}
