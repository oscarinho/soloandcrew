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
import { createClient } from "@/lib/supabase/server";
import { saveProfile, saveWorkspaceName } from "./actions";

const box = { border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem", maxWidth: 520 };
const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem" };

type SearchParams = Promise<{ ok?: string; error?: string }>;

export default function AjustesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <section>
      <h1>Ajustes</h1>
      <p>
        <Link href="/espacio/ajustes/conexiones">Conexiones con agentes (MCP)</Link>
      </p>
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
    supabase.from("profile").select("display_name, timezone").eq("user_id", user.id).maybeSingle(),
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
        <p role="alert" style={{ color: "#b00" }}>
          {error}
        </p>
      )}

      <form action={saveProfile} style={box}>
        <h2>Tu perfil</h2>
        <label style={field}>
          Nombre visible
          <input name="display_name" defaultValue={displayName} required maxLength={DISPLAY_NAME_MAX} />
        </label>
        <label style={field}>
          Zona horaria
          <select name="timezone" defaultValue={timezone}>
            {supportedTimezones().map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Guardar perfil</button>
      </form>

      {isOwner && workspace && (
        <form action={saveWorkspaceName} style={box}>
          <h2>Tu espacio</h2>
          <input type="hidden" name="workspace_id" value={workspace.id} />
          <label style={field}>
            Nombre del espacio
            <input name="workspace_name" defaultValue={workspace.name} required maxLength={WORKSPACE_NAME_MAX} />
          </label>
          <button type="submit">Guardar nombre</button>
        </form>
      )}
    </>
  );
}
