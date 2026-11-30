import { PageHeader } from "@/components/ui/page-header";
import { Table } from "@/components/ui/table";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { INVITABLE_ROLES, ROLE_LABELS, STATUS_LABELS, needsAccessGrants } from "@/lib/equipo/validation";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/supabase/types";
import { addGrant, changeRole, removeGrant, revokeInvite } from "./actions";
import { InviteForm, RemoveMemberButton } from "./ui";

const PATH = "/espacio/ajustes/equipo";

type SearchParams = Promise<{ ok?: string; error?: string }>;
type MemberRow = Pick<Tables<"membership">, "id" | "user_id" | "role" | "status" | "created_at">;
type InvitationRow = Pick<Tables<"invitation">, "id" | "email" | "role" | "expires_at">;

const OK_MESSAGES: Record<string, string> = {
  anulada: "Invitación anulada.",
  rol: "Rol actualizado.",
  quitado: "Acceso quitado.",
  asignado: "Acceso asignado.",
  "acceso-quitado": "Asignación quitada.",
};

function fmt(ts: string): string {
  return new Date(ts).toLocaleString("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
}

export default function EquipoPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <section>
      <p>
        <Link href="/espacio/ajustes">← Ajustes</Link>
      </p>
      <PageHeader title="Equipo" />
      <Suspense fallback={<p>Cargando…</p>}>
        <Equipo searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Equipo({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${PATH}`);

  const { data: workspaces } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspace = workspaces?.[0];
  if (!workspace) return <p>No tienes un espacio activo.</p>;

  const { data: isOwner } = await supabase.rpc("has_role", { ws: workspace.id, roles: ["owner"] });
  if (isOwner !== true) return <p>Solo el dueño gestiona el equipo.</p>;

  const [members, invitations, grants, companies, boards, whiteboards] = await Promise.all([
    supabase
      .from("membership")
      .select("id, user_id, role, status, created_at")
      .eq("workspace_id", workspace.id)
      .order("created_at"),
    supabase
      .from("invitation")
      .select("id, email, role, expires_at")
      .eq("workspace_id", workspace.id)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    supabase.from("access_grant").select("id, membership_id, resource_type, resource_id").eq("workspace_id", workspace.id),
    supabase.from("company").select("id, name").eq("workspace_id", workspace.id).order("name"),
    supabase.from("board").select("id, name").eq("workspace_id", workspace.id).is("archived_at", null).order("name"),
    supabase.from("whiteboard").select("id, title").eq("workspace_id", workspace.id).order("title"),
  ]);

  const memberRows: MemberRow[] = members.data ?? [];
  const pending: InvitationRow[] = invitations.data ?? [];
  // profile_select solo deja leer perfiles de miembros activos; el resto sale «Miembro».
  const { data: profiles } =
    memberRows.length > 0
      ? await supabase
          .from("profile")
          .select("user_id, display_name")
          .in(
            "user_id",
            memberRows.map((m) => m.user_id),
          )
      : { data: [] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.user_id, p.display_name]));
  const displayName = (userId: string) => (userId === user.id ? "Tú" : nameOf.get(userId) || "Miembro");

  const activeOwners = memberRows.filter((m) => m.role === "owner" && m.status === "active").length;

  const resourceName = new Map<string, string>();
  for (const c of companies.data ?? []) resourceName.set(`client:${c.id}`, c.name);
  for (const b of boards.data ?? []) resourceName.set(`project:${b.id}`, `Tablero: ${b.name}`);
  for (const w of whiteboards.data ?? []) resourceName.set(`project:${w.id}`, `Pizarra: ${w.title}`);
  const grantsByMember = new Map<string, NonNullable<typeof grants.data>>();
  for (const g of grants.data ?? []) {
    const list = grantsByMember.get(g.membership_id) ?? [];
    list.push(g);
    grantsByMember.set(g.membership_id, list);
  }

  const scoped = memberRows.filter((m) => m.status === "active" && needsAccessGrants(m.role));

  return (
    <>
      {ok && OK_MESSAGES[ok] && <p role="status">{OK_MESSAGES[ok]}</p>}
      {error && (
        <p role="alert" className="notice-error">
          {error}
        </p>
      )}

      <InviteForm workspaceId={workspace.id} />

      <h2>Miembros</h2>
      <Table className="min-w-xl">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Rol</th>
            <th>Estado</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {memberRows.map((m) => {
            const isLastOwner = m.role === "owner" && m.status === "active" && activeOwners <= 1;
            // Promover o degradar dueños queda fuera (transferir la propiedad).
            const editable = m.status === "active" && m.role !== "owner";
            const name = displayName(m.user_id);
            return (
              <tr key={m.id}>
                <td>{name}</td>
                <td>
                  {editable ? (
                    <form action={changeRole} className="flex gap-2">
                      <input type="hidden" name="membership_id" value={m.id} />
                      <select name="role" defaultValue={m.role} aria-label={`Rol de ${name}`}>
                        {INVITABLE_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                      <button type="submit">Cambiar</button>
                    </form>
                  ) : (
                    ROLE_LABELS[m.role]
                  )}
                </td>
                <td>{STATUS_LABELS[m.status]}</td>
                <td>{m.status === "active" && !isLastOwner && <RemoveMemberButton membershipId={m.id} name={name} />}</td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      <h2>Invitaciones pendientes</h2>
      {pending.length === 0 ? (
        <p>No hay invitaciones pendientes.</p>
      ) : (
        <Table className="min-w-xl">
          <thead>
            <tr>
              <th>Correo</th>
              <th>Rol</th>
              <th>Vence</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pending.map((inv) => (
              <tr key={inv.id}>
                <td>{inv.email}</td>
                <td>{ROLE_LABELS[inv.role]}</td>
                <td>{fmt(inv.expires_at)}</td>
                <td>
                  <form action={revokeInvite}>
                    <input type="hidden" name="invitation_id" value={inv.id} />
                    <button type="submit">Anular</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <h2>Accesos de freelancers y lectores</h2>
      {scoped.length === 0 ? (
        <p>No hay freelancers ni lectores activos.</p>
      ) : (
        scoped.map((m) => {
          const name = displayName(m.user_id);
          const list = grantsByMember.get(m.id) ?? [];
          return (
            <div key={m.id} className="form-card">
              <h3>
                {name} · {ROLE_LABELS[m.role]}
              </h3>
              {list.length === 0 ? (
                <p>Sin clientes ni proyectos asignados.</p>
              ) : (
                <ul>
                  {list.map((g) => (
                    <li key={g.id} className="flex items-center gap-2">
                      <span>
                        {g.resource_type === "client" ? "Cliente" : "Proyecto"}:{" "}
                        {resourceName.get(`${g.resource_type}:${g.resource_id}`) ?? "(no disponible)"}
                      </span>
                      <form action={removeGrant}>
                        <input type="hidden" name="grant_id" value={g.id} />
                        <button type="submit">Quitar</button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              <form action={addGrant} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="workspace_id" value={workspace.id} />
                <input type="hidden" name="membership_id" value={m.id} />
                <input type="hidden" name="kind" value="client" />
                <label className="field-stack">
                  Cliente
                  <select name="resource" required defaultValue="">
                    <option value="" disabled>
                      Elige una empresa
                    </option>
                    {(companies.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit">Asignar cliente</button>
              </form>
              <form action={addGrant} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="workspace_id" value={workspace.id} />
                <input type="hidden" name="membership_id" value={m.id} />
                <input type="hidden" name="kind" value="project" />
                <label className="field-stack">
                  Proyecto
                  <select name="resource" required defaultValue="">
                    <option value="" disabled>
                      Elige un tablero o pizarra
                    </option>
                    {(boards.data ?? []).map((b) => (
                      <option key={b.id} value={`board:${b.id}`}>
                        Tablero: {b.name}
                      </option>
                    ))}
                    {(whiteboards.data ?? []).map((w) => (
                      <option key={w.id} value={`whiteboard:${w.id}`}>
                        Pizarra: {w.title}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit">Asignar proyecto</button>
              </form>
            </div>
          );
        })
      )}
    </>
  );
}
