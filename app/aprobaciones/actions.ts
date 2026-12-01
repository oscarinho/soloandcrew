"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { decisionErrorMessage, parseDecision } from "@/lib/approvals/proposal";
import { parseUuid } from "@/lib/profile";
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

  if (input.approve) {
    const { data } = await supabase
      .from("change_proposal")
      .select("proposal_type")
      .eq("id", input.proposalId)
      .single();
    if (data?.proposal_type === "task.create") await applyTask(supabase, input.proposalId);
  }

  revalidatePath("/aprobaciones");
  redirect(`/aprobaciones?ok=${input.approve ? "approved" : "rejected"}`);
}

async function applyTask(supabase: Awaited<ReturnType<typeof createClient>>, proposalId: string) {
  const { error } = await supabase.rpc("apply_change_proposal", { p_proposal: proposalId });
  revalidatePath("/aprobaciones");
  if (error) redirect(`/aprobaciones?error=${encodeURIComponent("Aprobada, pero no se pudo crear la tarea")}`);

  revalidatePath("/espacio");
  revalidatePath("/espacio/tareas");
  redirect("/aprobaciones?ok=task-created");
}

export async function retryTaskProposal(formData: FormData) {
  const proposalId = parseUuid(formData.get("proposal_id"));
  if (!proposalId) redirect(`/aprobaciones?error=${encodeURIComponent("Solicitud inválida.")}`);
  await applyTask(await createClient(), proposalId);
}
