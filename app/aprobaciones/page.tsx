import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Table } from "@/components/ui/table";
import { Suspense } from "react";
import { diffPayload, type Json } from "@/lib/approvals/proposal";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { decideProposal } from "./actions";

type Proposal = Pick<
  Database["public"]["Tables"]["change_proposal"]["Row"],
  "id" | "proposal_type" | "resource_type" | "resource_id" | "payload" | "status" | "created_at"
>;
type AuditRow = Pick<
  Database["public"]["Tables"]["audit_event"]["Row"],
  "id" | "action" | "actor_type" | "target_id" | "created_at"
>;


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
    .select("id, proposal_type, resource_type, resource_id, payload, status, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  const pending = (pendingData ?? []) as Proposal[];

  const { data: auditData } = await supabase
    .from("audit_event")
    .select("id, action, actor_type, target_id, created_at")
    .eq("target_table", "change_proposal")
    .order("created_at", { ascending: false })
    .limit(20);
  const audit = (auditData ?? []) as AuditRow[];

  return (
    <section className="space-y-4">
      <PageHeader title="Aprobaciones" />

      {ok && (
        <p role="status" className="notice-success">
          Propuesta {ok === "approved" ? "aprobada" : "rechazada"}. Quedó en auditoría.
        </p>
      )}
      {error && (
        <p role="alert" className="notice-error">
          {error}
        </p>
      )}

      <h2 className="flex items-center gap-2">Pendientes <Badge>{pending.length}</Badge></h2>
      {pending.length === 0 && <Card><EmptyState title="No hay propuestas pendientes." /></Card>}

      {pending.map((p) => (
        <Card key={p.id} className="space-y-4" aria-label={`Propuesta ${p.id}`}>
          <p>
            <strong>{p.proposal_type}</strong> · {p.resource_type} {p.resource_id.slice(0, 8)} ·{" "}
            {new Date(p.created_at).toLocaleString("es")}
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
          <form action={decideProposal} className="flex flex-wrap gap-2">
            <input type="hidden" name="proposal_id" value={p.id} />
            <Button type="submit" name="decision" value="approve">
              Aprobar
            </Button>
            <Button type="submit" name="decision" value="reject" variant="destructive">
              Rechazar
            </Button>
          </form>
        </Card>
      ))}

      <h2>Auditoría reciente</h2>
      {audit.length === 0 ? (
        <Card><EmptyState title="Sin eventos visibles." compact /></Card>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card text-sm shadow-card">
          {audit.map((a) => (
            <li key={a.id} className="px-4 py-3 text-muted-foreground">
              {new Date(a.created_at).toLocaleString("es")} · {a.action} · {a.actor_type} ·{" "}
              {a.target_id?.slice(0, 8)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
