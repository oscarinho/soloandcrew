import { PageHeader } from "@/components/ui/page-header";
import { Table } from "@/components/ui/table";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { grantState } from "@/lib/mcp/connections";
import { createClient } from "@/lib/supabase/server";
import { revokeToken } from "./actions";
import { CreateTokenForm } from "./ui";

type SearchParams = Promise<{ ok?: string; error?: string }>;


function fmt(ts: string | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
}

export default function ConexionesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <section>
      <p>
        <Link href="/espacio/ajustes">← Ajustes</Link>
      </p>
      <PageHeader title="Conexiones" />
      <p className="max-w-prose text-muted-foreground">
        Un token personal deja que un agente compatible con MCP (por ejemplo, Claude Code) lea tus tareas de hoy, tus
        seguimientos, las empresas visibles y el resumen de tu espacio, con tus mismos permisos. Si lo habilitas,
        también puede enviar propuestas de tareas a Aprobaciones.
      </p>
      <Suspense fallback={<p>Cargando…</p>}>
        <Conexiones searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Conexiones({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/ajustes/conexiones");

  const { data: workspaces } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspace = workspaces?.[0];
  if (!workspace) return <p>No tienes un espacio activo.</p>;

  const { data: membership } = await supabase
    .from("membership")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  // Solo los tokens propios (el owner vería también los de otros miembros por RLS).
  const { data: grants } = membership
    ? await supabase
        .from("agent_grant")
        .select("id, name, created_at, expires_at, revoked_at")
        .eq("workspace_id", workspace.id)
        .eq("on_behalf_of", membership.id)
        .order("created_at", { ascending: false })
    : { data: [] };

  return (
    <>
      {ok === "revocado" && <p role="status">Token revocado. El agente ya no puede usarlo.</p>}
      {error && (
        <p role="alert" className="notice-error">
          {error}
        </p>
      )}

      <CreateTokenForm workspaceId={workspace.id} />

      <h2>Mis tokens</h2>
      {!grants || grants.length === 0 ? (
        <p>Aún no has creado tokens.</p>
      ) : (
        <Table className="min-w-xl">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Creado</th>
              <th>Vence</th>
              <th>Revocado</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {grants.map((g) => {
              const state = grantState(g);
              return (
                <tr key={g.id}>
                  <td>{g.name}</td>
                  <td>{fmt(g.created_at)}</td>
                  <td>{g.expires_at ? fmt(g.expires_at) : "Sin vencimiento"}</td>
                  <td>{fmt(g.revoked_at)}</td>
                  <td>{state}</td>
                  <td>
                    {!g.revoked_at && (
                      <form action={revokeToken}>
                        <input type="hidden" name="grant_id" value={g.id} />
                        <button type="submit">Revocar</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <p>
        Cómo conectar otros clientes: ver <code>docs/mcp.md</code> en el repositorio.
      </p>
    </>
  );
}
