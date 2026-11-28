import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export async function getIdentityContext() {
  const supabase: SupabaseClient<Database> = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/identidad");

  const { data: identity, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || identity?.claims.agent_grant_id) return null;

  const { data: workspace, error } = await supabase.from("workspace")
    .select("id").order("created_at").limit(1).maybeSingle();
  if (error) throw new Error("No se pudo consultar el espacio.");
  if (!workspace) return null;

  const { data: canRead } = await supabase.rpc("has_role", { ws: workspace.id, roles: ["owner"] });
  if (!canRead) return null;

  const { data: membership, error: memberError } = await supabase.from("membership").select("id")
    .eq("workspace_id", workspace.id).eq("user_id", user.id).eq("status", "active").eq("role", "owner").maybeSingle();
  if (memberError) throw new Error("No se pudo consultar la membresía.");
  if (!membership) return null;
  return { supabase, workspaceId: workspace.id, ownerId: membership.id };
}
