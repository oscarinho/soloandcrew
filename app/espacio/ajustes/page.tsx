import { PageHeader } from "@/components/ui/page-header";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  DEFAULT_TIMEZONE,
  DISPLAY_NAME_MAX,
  WORKSPACE_NAME_MAX,
  defaultDisplayName,
  supportedTimezones,
} from "@/lib/profile";
import { TOOLS_HREF } from "@/lib/nav";
import { createClient } from "@/lib/supabase/server";
import { saveProfile, saveWorkspaceName } from "./actions";


type SearchParams = Promise<{ ok?: string; error?: string }>;

export default function AjustesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <section>
      <PageHeader title="Ajustes" />
      <p>
        <Link href="/espacio/ajustes/conexiones">Conexiones con agentes (MCP)</Link>
      </p>
      <p>
        <Link href="/espacio/ajustes/equipo">Equipo</Link>
      </p>
      <p><Link href={TOOLS_HREF}>Más herramientas</Link></p>
      <Suspense fallback={<p>Cargando…</p>}>
        <Ajustes searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Ajustes({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/ajustes");

  const [{ data: profile }, { data: workspaces }] = await Promise.all([
    supabase.from("profile").select("display_name, timezone, wip_limit").eq("user_id", user.id).maybeSingle(),
    supabase.from("workspace").select("id, name").order("created_at").limit(1),
  ]);
  const workspace = workspaces?.[0];

  let isOwner = false;
  if (workspace) {
    const { data } = await supabase.rpc("has_role", { ws: workspace.id, roles: ["owner"] });
    isOwner = data === true;
  }

  const displayName = profile?.display_name ?? defaultDisplayName(user);
  const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;

  return (
    <>
      {ok === "perfil" && <p role="status">Perfil guardado.</p>}
      {ok === "espacio" && <p role="status">Nombre del espacio guardado.</p>}
      {error && (
        <p role="alert" className="notice-error">
          {error}
        </p>
      )}

      <form action={saveProfile} className="form-card">
        <h2>Tu perfil</h2>
        <label className="field-stack">
          Nombre visible
          <input name="display_name" defaultValue={displayName} required maxLength={DISPLAY_NAME_MAX} />
        </label>
        <label className="field-stack">
          Zona horaria
          <select name="timezone" defaultValue={timezone}>
            {supportedTimezones().map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>
        <label className="field-stack">
          Límite de tareas en curso
          <input name="wip_limit" type="number" min={1} max={20} step={1} defaultValue={profile?.wip_limit ?? 3} required />
        </label>
        <button type="submit">Guardar perfil</button>
      </form>

      {isOwner && workspace && (
        <form action={saveWorkspaceName} className="form-card">
          <h2>Tu espacio</h2>
          <input type="hidden" name="workspace_id" value={workspace.id} />
          <label className="field-stack">
            Nombre del espacio
            <input name="workspace_name" defaultValue={workspace.name} required maxLength={WORKSPACE_NAME_MAX} />
          </label>
          <button type="submit">Guardar nombre</button>
        </form>
      )}
    </>
  );
}
