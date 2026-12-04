import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Table } from "@/components/ui/table";
import Link from "next/link";
import { crmPermissions } from "@/lib/crm/queries";
import { Suspense } from "react";
import { canDecide, type MemberRole } from "@/lib/approvals/can-decide";
import { actorLabel, proposalTypeLabel, resourceTypeLabel, UNNAMED_RESOURCE } from "@/lib/approvals/labels";
import { diffPayload, type Json } from "@/lib/approvals/proposal";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { decideProposal, retryTaskProposal } from "./actions";

type Proposal = Pick<
  Database["public"]["Tables"]["change_proposal"]["Row"],
  | "id"
  | "workspace_id"
  | "proposal_type"
  | "resource_type"
  | "resource_id"
  | "proposed_by"
  | "payload"
  | "status"
  | "created_at"
>;
type AuditRow = Pick<
  Database["public"]["Tables"]["audit_event"]["Row"],
  "id" | "action" | "actor_type" | "created_at"
>;
type Db = Awaited<ReturnType<typeof createClient>>;
type Decider = { membershipId: string; role: MemberRole; delegatedTypes: string[] };

// Membresías activas del usuario y sus delegaciones vigentes (RLS filtra).
async function loadDeciders(supabase: Db, userId: string): Promise<Map<string, Decider>> {
  const { data: memberships } = await supabase
    .from("membership")
    .select("id, workspace_id, role")
    .eq("user_id", userId)
    .eq("status", "active");
  const byWorkspace = new Map<string, Decider>();
  for (const m of memberships ?? []) {
    byWorkspace.set(m.workspace_id, { membershipId: m.id, role: m.role, delegatedTypes: [] });
  }
  const employeeIds = (memberships ?? []).filter((m) => m.role === "employee").map((m) => m.id);
  if (employeeIds.length > 0) {
    const now = new Date().toISOString();
    const { data: delegations } = await supabase
      .from("approval_delegation")
      .select("workspace_id, proposal_type")
      .in("delegate_membership_id", employeeIds)
      .is("revoked_at", null)
      .lte("valid_from", now)
      .or(`valid_until.is.null,valid_until.gt.${now}`);
    for (const d of delegations ?? []) byWorkspace.get(d.workspace_id)?.delegatedTypes.push(d.proposal_type);
  }
  return byWorkspace;
}

// Nombre visible de cada recurso: cliente → company.name; proyecto → título en
// board, whiteboard, design o doc. Consultas por lote; RLS filtra.
async function loadResourceNames(supabase: Db, proposals: Proposal[]): Promise<Map<string, string>> {
  const ids = (type: Proposal["resource_type"]) =>
    [...new Set(proposals.filter((p) => p.resource_type === type).map((p) => p.resource_id))];
  const clientIds = ids("client");
  const projectIds = ids("project");
  const none = Promise.resolve({ data: [] as { id: string; label: string }[] });
  const [companies, boards, whiteboards, designs, docs] = await Promise.all([
    clientIds.length
      ? supabase.from("company").select("id, label:name").in("id", clientIds)
      : none,
    projectIds.length ? supabase.from("board").select("id, label:name").in("id", projectIds) : none,
    projectIds.length ? supabase.from("whiteboard").select("id, label:title").in("id", projectIds) : none,
    projectIds.length ? supabase.from("design").select("id, label:title").in("id", projectIds) : none,
    projectIds.length ? supabase.from("doc").select("id, label:title").in("id", projectIds) : none,
  ]);
  const names = new Map<string, string>();
  for (const res of [companies, boards, whiteboards, designs, docs]) {
    for (const row of res.data ?? []) {
      if (row.label?.trim() && !names.has(row.id)) names.set(row.id, row.label.trim());
    }
  }
  return names;
}


type SearchParams = Promise<{ ok?: string; error?: string }>;

export default function AprobacionesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <section className="space-y-4">
          <PageHeader title="Aprobaciones" />
          <p>Cargando…</p>
        </section>
      }
    >
      <Bandeja searchParams={searchParams} />
    </Suspense>
  );
}

async function Bandeja({ searchParams }: { searchParams: SearchParams }) {
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <section className="space-y-4">
        <PageHeader title="Aprobaciones" />
        <p>Inicia sesión para ver tus propuestas pendientes.</p>
      </section>
    );
  }

  // RLS filtra: solo propuestas de workspaces y recursos a los que el usuario accede.
  const { data: pendingData } = await supabase
    .from("change_proposal")
    .select("id, workspace_id, proposal_type, resource_type, resource_id, proposed_by, payload, status, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  const pending = (pendingData ?? []) as Proposal[];

  const [deciders, names] = await Promise.all([
    loadDeciders(supabase, user.id),
    loadResourceNames(supabase, pending),
  ]);
  const mayDecide = (p: Proposal) => {
    const me = deciders.get(p.workspace_id);
    return canDecide({
      role: me?.role,
      delegatedTypes: me?.delegatedTypes ?? [],
      proposalType: p.proposal_type,
      isOwnProposal: me?.membershipId === p.proposed_by,
    });
  };

  const approverIds = [...deciders.values()]
    .filter((m) => m.role === "owner" || m.role === "employee")
    .map((m) => m.membershipId);
  const { data: retryable } = approverIds.length
    ? await supabase
        .from("change_proposal")
        .select("id, payload")
        .eq("status", "approved")
        .eq("proposal_type", "task.create")
        .in("decided_by", approverIds)
        .is("applied_at", null)
        .order("decided_at", { ascending: false })
        .limit(20)
    : { data: [] };

  const { data: auditData } = await supabase
    .from("audit_event")
    .select("id, action, actor_type, created_at")
    .eq("target_table", "change_proposal")
    .order("created_at", { ascending: false })
    .limit(20);
  const audit = (auditData ?? []) as AuditRow[];

  return (
    <section className="space-y-4">
      <PageHeader title="Aprobaciones" />

      {ok && (
        <p role="status" className="notice-success">
          {ok === "task-created"
            ? "Propuesta aprobada. Tarea creada."
            : `Propuesta ${ok === "approved" ? "aprobada" : "rechazada"}. Quedó en auditoría.`}
        </p>
      )}
      {error && (
        <p role="alert" className="notice-error">
          {error}
        </p>
      )}

      <h2 className="flex items-center gap-2">Pendientes <Badge>{pending.length}</Badge></h2>
      {pending.length === 0 && (
        <Card>
          <EmptyState title="No hay propuestas pendientes."
            description="Aquí llegan las propuestas de tu agente. Nada se crea ni se publica hasta que tú lo apruebes."
            action={[...deciders.values()].some(({ role }) => crmPermissions(role).canWrite) && (
              <Link className="button-link" href="/espacio/ajustes/conexiones">Conectar un agente</Link>
            )} />
        </Card>
      )}

      {pending.map((p) => (
        <Card key={p.id} className="space-y-4" aria-label={`Propuesta ${p.id}`}>
          <p>
            <strong>{proposalTypeLabel(p.proposal_type)}</strong> · {resourceTypeLabel(p.resource_type)} ·{" "}
            {names.get(p.resource_id) ?? UNNAMED_RESOURCE} · {new Date(p.created_at).toLocaleString("es")}
          </p>
          <Table className="min-w-sm">
            <thead>
              <tr>
                <th>Campo</th>
                <th>Antes</th>
                <th>Después</th>
              </tr>
            </thead>
            <tbody>
              {diffPayload(p.payload as Json).map((row) => (
                <tr key={row.field} className={row.changed ? "bg-primary/5" : undefined}>
                  <td>{row.field}</td>
                  <td>{row.before}</td>
                  <td>{row.after}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          {mayDecide(p) ? (
            <form action={decideProposal} className="flex flex-wrap gap-2">
              <input type="hidden" name="proposal_id" value={p.id} />
              <Button type="submit" name="decision" value="approve">
                Aprobar
              </Button>
              <Button type="submit" name="decision" value="reject" variant="destructive">
                Rechazar
              </Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Solo lectura: no puedes decidir esta propuesta.</p>
          )}
        </Card>
      ))}

      {!!retryable?.length && (
        <>
          <h2>Aprobadas recientes</h2>
          {retryable.map((p) => (
            <Card key={p.id}>
              <form action={retryTaskProposal} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="proposal_id" value={p.id} />
                <span>{diffPayload(p.payload).find((field) => field.field === "title")?.after ?? "Tarea aprobada"}</span>
                <Button type="submit">Crear tarea</Button>
              </form>
            </Card>
          ))}
        </>
      )}

      <h2>Auditoría reciente</h2>
      {audit.length === 0 ? (
        <Card><EmptyState title="Sin eventos visibles." compact /></Card>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card text-sm shadow-card">
          {audit.map((a) => (
            <li key={a.id} className="px-4 py-3 text-muted-foreground">
              {new Date(a.created_at).toLocaleString("es")} · {a.action} · {actorLabel(a.actor_type)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
