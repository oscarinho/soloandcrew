import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export async function getMediaContext() {
  const supabase: SupabaseClient<Database> = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/biblioteca");

  const { data: workspace, error } = await supabase
    .from("workspace")
    .select("id")
    .order("created_at")
    .limit(1)
    .maybeSingle();

  if (error) throw new Error("No se pudo consultar el espacio.");
  if (!workspace) return null;

  const [{ data: canWrite }, { data: identity, error: claimsError }] = await Promise.all([
    supabase.rpc("has_role", { ws: workspace.id, roles: ["owner", "employee"] }),
    supabase.auth.getClaims(),
  ]);
  return {
    supabase,
    workspaceId: workspace.id,
    canWrite: canWrite === true && !claimsError && !identity?.claims.agent_grant_id,
  };
}
