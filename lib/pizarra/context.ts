import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

// manage: crear, archivar, renombrar y borrar (owner y employee).
// draw: puede intentar editar el dibujo; para contractor la RLS decide qué pizarras.
export async function whiteboardContext() {
  const supabase: SupabaseClient<Database> = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/pizarra");
  const { data: workspace, error } = await supabase.from("workspace").select("id")
    .order("created_at").limit(1).maybeSingle();
  if (error) throw new Error("No se pudo consultar el espacio.");
  if (!workspace) return null;

  const [{ data: person, error: claimsError }, { data: manager }, { data: contractor }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("has_role", { ws: workspace.id, roles: ["owner", "employee"] }),
    supabase.rpc("has_role", { ws: workspace.id, roles: ["contractor"] }),
  ]);
  const human = Boolean(person) && !claimsError && !person?.claims.agent_grant_id;
  return {
    supabase,
    workspaceId: workspace.id,
    manage: human && manager === true,
    draw: human && (manager === true || contractor === true),
  };
}
