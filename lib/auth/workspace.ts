// Primer login: si el usuario no pertenece a ningún workspace activo, crea uno
// con public.create_workspace (RPC security definer: workspace + membership
// owner activa + audit_event). Nunca usa la service role key.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

type Client = SupabaseClient<Database>;

export type WorkspaceUser = {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

export function defaultWorkspaceName(user: WorkspaceUser): string {
  const meta = user.user_metadata ?? {};
  const fullName = typeof meta.full_name === "string" ? meta.full_name.trim() : "";
  const name = typeof meta.name === "string" ? meta.name.trim() : "";
  const emailUser = user.email?.split("@")[0]?.trim() ?? "";
  const base = fullName || name || emailUser;
  return base ? `Espacio de ${base}`.slice(0, 120) : "Mi espacio";
}

export type EnsureResult =
  | { ok: true; workspaceId: string; created: boolean }
  | { ok: false; error: string };

export async function ensureWorkspace(supabase: Client, user: WorkspaceUser): Promise<EnsureResult> {
  // RLS (workspace_select = is_member) devuelve solo workspaces con membresía activa,
  // cualquier rol: un contractor o viewer invitado no recibe un workspace propio.
  const { data, error } = await supabase.from("workspace").select("id").limit(1);
  if (error) return { ok: false, error: "No se pudo leer tu espacio." };
  if (data && data.length > 0) return { ok: true, workspaceId: data[0].id, created: false };

  const { data: newId, error: rpcError } = await supabase.rpc("create_workspace", {
    p_name: defaultWorkspaceName(user),
  });
  if (rpcError || !newId) return { ok: false, error: "No se pudo crear tu espacio." };
  return { ok: true, workspaceId: newId, created: true };
}
