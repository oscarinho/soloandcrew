import type { SupabaseClient } from "@supabase/supabase-js";
import { pendingCount } from "@/lib/nav";
import type { Database } from "@/lib/supabase/types";

// Usa la sesión del layout y el mismo filtro de la lista de Aprobaciones.
export async function countPendingApprovals(supabase: SupabaseClient<Database>): Promise<number> {
  const { count, error } = await supabase.from("change_proposal")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return error ? 0 : pendingCount(count);
}
