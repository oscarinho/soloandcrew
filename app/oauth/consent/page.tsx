import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { oauthAuthorizationId, oauthRedirect } from "@/lib/mcp/oauth";
import { GRANT_OPTIONS } from "@/lib/mcp/permissions";
import { createClient } from "@/lib/supabase/server";
import { decideAuthorization } from "./actions";

type SearchParams = Promise<{ authorization_id?: string; error?: string }>;

export default function ConsentPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <PageHeader title="Autorizar conexión MCP" />
      <Suspense fallback={<p>Cargando…</p>}><Consent searchParams={searchParams} /></Suspense>
    </main>
  );
}

async function Consent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (params.error === "grant") {
    return (
      <p role="alert">
        No se pudo guardar la conexión y no se envió nada a la aplicación que pidió el acceso. Vuelve a conectar
        desde esa aplicación. Si sigue fallando, revoca la conexión en Ajustes → Conexiones y vuelve a intentarlo.
      </p>
    );
  }
  const id = oauthAuthorizationId(params.authorization_id);
  if (!id) return <p role="alert">La solicitud de conexión es inválida o fue denegada.</p>;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) return <p role="alert">La solicitud de conexión ya no está disponible.</p>;
  if ("redirect_url" in data) {
    const destination = oauthRedirect(data.redirect_url);
    if (destination) redirect(destination.href);
    return <p role="alert">La conexión fue denegada porque el dominio de redirección está fuera de la lista permitida.</p>;
  }

  const callback = oauthRedirect(data.redirect_uri);
  if (!callback) {
    await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    return <p role="alert">La conexión fue denegada porque el dominio de redirección está fuera de la lista permitida.</p>;
  }

  const { data: memberships } = await supabase.from("membership").select("workspace_id")
    .eq("user_id", user.id).eq("status", "active");
  const active = memberships?.map((m) => m.workspace_id) ?? [];
  const { data: workspaces } = active.length
    ? await supabase.from("workspace").select("id, name").in("id", active).order("name")
    : { data: [] };

  return (
    <form action={decideAuthorization} className="form-card space-y-3">
      <input type="hidden" name="authorization_id" value={id} />
      {params.error && <p role="alert">No se pudo autorizar la conexión. Revisa el espacio e inténtalo de nuevo.</p>}
      <p><strong>{data.client.name}</strong> solicita acceso. Volverás a <strong>{callback.hostname}</strong>.</p>
      {data.scope && <p>El cliente solicita los permisos de identidad <code>{data.scope}</code>.</p>}
      <p>Podrá consultar las tareas de hoy, los seguimientos y el contexto que ves en el espacio elegido.</p>
      <p>No puede publicar, enviar mensajes ni contactar a nadie.</p>
      {workspaces?.length ? (
        <>
          <label className="field-stack">
            Espacio
            <select name="workspace_id" required>
              {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
            </select>
          </label>
          <fieldset className="space-y-2">
            <legend>Permisos opcionales</legend>
            {GRANT_OPTIONS.map(({ arg, label }) => (
              <label className="flex items-center gap-2" key={arg}><input type="checkbox" name={arg} />{label}</label>
            ))}
          </fieldset>
          <button type="submit" name="decision" value="allow">Permitir</button>
        </>
      ) : <p>Necesitas una membresía activa para conectar un espacio.</p>}
      <button type="submit" name="decision" value="deny" formNoValidate>Denegar</button>
    </form>
  );
}
