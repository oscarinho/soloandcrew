"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { validateTokenDays, validateTokenName } from "@/lib/mcp/connections";
import { grantOptions } from "@/lib/mcp/permissions";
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

  const { data, error } = await supabase.rpc("create_personal_token_v3", {
    p_workspace: workspaceId,
    p_name: name.value,
    p_days: days.value,
    ...grantOptions(formData),
  });
  if (error || typeof data !== "string") return { error: "No se pudo crear el token." };

  revalidatePath(PATH);
  return { token: data, name: name.value };
}

// La revocación de aplicación corta el acceso aunque el JWT OAuth siga vigente.
export async function revokeToken(formData: FormData) {
  const grantId = parseUuid(formData.get("grant_id"));
  if (!grantId) redirect(`${PATH}?error=${encodeURIComponent("Solicitud inválida.")}`);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agent_grant")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", grantId)
    .is("revoked_at", null)
    .select("id, oauth_client_id, created_by");
  if (error || !data || data.length === 0) {
    redirect(`${PATH}?error=${encodeURIComponent("No se pudo revocar la conexión.")}`);
  }

  // También para concesiones vencidas (siguen con revoked_at nulo): revocar en Auth marca el
  // consentimiento como revocado y la próxima conexión vuelve a pasar por /oauth/consent, que crea la
  // concesión. Sin esto, Auth podría saltar el consentimiento y el MCP respondería 401 en bucle.
  // Solo se llama si quien revoca es quien creó la conexión (revokeGrant actúa sobre su sesión).
  const grant = data[0];
  if (grant.oauth_client_id) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id === grant.created_by) await supabase.auth.oauth.revokeGrant({ clientId: grant.oauth_client_id });
  }
  revalidatePath(PATH);
  redirect(`${PATH}?ok=revocado`);
}
