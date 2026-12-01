"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { validateTokenDays, validateTokenName } from "@/lib/mcp/connections";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

const PATH = "/espacio/ajustes/conexiones";

export type CreateTokenState = { token?: string; name?: string; error?: string };

// Crea un token personal. El
// token vuelve solo en el estado de esta acción: no va a la URL ni se guarda.
export async function createToken(_prev: CreateTokenState, formData: FormData): Promise<CreateTokenState> {
  const workspaceId = parseUuid(formData.get("workspace_id"));
  if (!workspaceId) return { error: "Solicitud inválida." };
  const name = validateTokenName(formData.get("name"));
  if (!name.ok) return { error: name.error };
  const days = validateTokenDays(formData.get("days"));
  if (!days.ok) return { error: days.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${PATH}`);

  const { data, error } = await supabase.rpc("create_personal_token_v2", {
    p_workspace: workspaceId,
    p_name: name.value,
    p_days: days.value,
    p_can_propose: formData.get("can_propose") === "on",
  });
  if (error || typeof data !== "string") return { error: "No se pudo crear el token." };

  revalidatePath(PATH);
  return { token: data, name: name.value };
}

// Revoca un token propio: escribe revoked_at (política agent_grant_revoke).
export async function revokeToken(formData: FormData) {
  const grantId = parseUuid(formData.get("grant_id"));
  if (!grantId) redirect(`${PATH}?error=${encodeURIComponent("Solicitud inválida.")}`);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agent_grant")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", grantId)
    .is("revoked_at", null)
    .select("id");
  if (error || !data || data.length === 0) {
    redirect(`${PATH}?error=${encodeURIComponent("No se pudo revocar el token.")}`);
  }

  revalidatePath(PATH);
  redirect(`${PATH}?ok=revocado`);
}
