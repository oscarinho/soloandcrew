import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export async function getGenerationContext() {
  const supabase: SupabaseClient<Database> = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: "anonymous" } as const;

  const [{ data: workspace, error }, { data: identity, error: claimsError }] = await Promise.all([
    supabase.from("workspace").select("id").order("created_at").limit(1).maybeSingle(),
    supabase.auth.getClaims(),
  ]);
  if (error) throw new Error("No se pudo consultar el espacio.");
  if (!workspace || claimsError) return { status: "unavailable" } as const;

  const { data: membership, error: memberError } = await supabase.from("membership").select("role")
    .eq("workspace_id", workspace.id).eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (memberError) throw new Error("No se pudo consultar el rol del espacio.");

  const person = !identity?.claims.agent_grant_id;
  return {
    status: "ready",
    supabase,
    workspaceId: workspace.id,
    owner: person && membership?.role === "owner",
    canGenerate: person && (membership?.role === "owner" || membership?.role === "employee"),
  } as const;
}

export type GenerationContext = Extract<Awaited<ReturnType<typeof getGenerationContext>>, { status: "ready" }>;
