"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { oauthAuthorizationId, oauthRedirect } from "@/lib/mcp/oauth";
import { grantOptions } from "@/lib/mcp/permissions";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export async function decideAuthorization(formData: FormData) {
  const id = oauthAuthorizationId(formData.get("authorization_id"));
  const decision = formData.get("decision");
  if (!id || (decision !== "allow" && decision !== "deny")) redirect("/oauth/consent?error=1");
  const path = `/oauth/consent?authorization_id=${encodeURIComponent(id)}`;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) redirect(`${path}&error=1`);
  if ("redirect_url" in data) {
    const destination = oauthRedirect(data.redirect_url);
    if (destination) redirect(destination.href);
    redirect("/oauth/consent?error=1");
  }

  const callback = oauthRedirect(data.redirect_uri);
  if (!callback || decision === "deny") {
    const denied = await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    const destination = denied.data && oauthRedirect(denied.data.redirect_url);
    if (callback && destination?.origin === callback.origin) redirect(destination.href);
    redirect("/oauth/consent?error=1");
  }

  const workspaceId = parseUuid(formData.get("workspace_id"));
  if (!workspaceId) redirect(`${path}&error=1`);

  // 1. Aprobar primero. Si falla, las concesiones previas quedan intactas.
  const approved = await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true });
  const destination = approved.data && oauthRedirect(approved.data.redirect_url);
  if (approved.error || destination?.origin !== callback.origin) redirect(`${path}&error=1`);

  // 2. Solo después se crea la concesión (revoca las previas de este cliente y crea la nueva).
  // Si falla, no se redirige: el código de autorización nunca llega al cliente y caduca.
  const grant = await supabase.rpc("oauth_grant_create", {
    p_workspace: workspaceId, p_client_id: data.client.id, p_client_name: data.client.name,
    ...grantOptions(formData),
  });
  if (grant.error || !grant.data) redirect("/oauth/consent?error=grant");

  // 3. Se redirige al cliente solo si ambas cosas salieron bien.
  revalidatePath("/espacio/ajustes/conexiones");
  redirect(destination.href);
}
