import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

export async function documentContext() {
  const supabase: SupabaseClient<Database> = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/documentos");
  const { data: workspace, error } = await supabase.from("workspace").select("id")
    .order("created_at").limit(1).maybeSingle();
  if (error) throw new Error("No se pudo consultar el espacio.");
  if (!workspace) return null;

  const [{ data: identity, error: claimsError }, { data: manager }, { data: contractor }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("has_role", { ws: workspace.id, roles: ["owner", "employee"] }),
    supabase.rpc("has_role", { ws: workspace.id, roles: ["contractor"] }),
  ]);
  const human = Boolean(identity) && !claimsError && !identity?.claims.agent_grant_id;
  return {
    supabase, workspaceId: workspace.id, manage: human && manager === true,
    edit: human && (manager === true || contractor === true),
  };
}

export type DocumentContext = NonNullable<Awaited<ReturnType<typeof documentContext>>>;

export async function visibleDocuments(context: DocumentContext, filters?: { query: string; includeArchived: boolean }) {
  let query = context.supabase.from("doc").select("id,parent_id,title,icon,tags,position,archived_at")
    .eq("workspace_id", context.workspaceId);
  if (filters && !filters.includeArchived) query = query.is("archived_at", null);
  if (filters?.query) query = query.textSearch("search_tsv", filters.query, { type: "websearch", config: "spanish" });
  query.order("position").order("id");
  const size = 200;
  const rows: NonNullable<Awaited<typeof query>["data"]> = [];
  for (let offset = 0; ; offset += size) {
    const { data, error } = await query.range(offset, offset + size - 1);
    if (error) throw new Error("No se pudieron consultar los documentos.");
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
