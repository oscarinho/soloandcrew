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

const box = { border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem" };
const cell = { border: "1px solid #eee", padding: "0.25rem 0.5rem", textAlign: "left" as const };

type SearchParams = Promise<{ ok?: string; error?: string }>;

export default function AprobacionesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <main style={{ fontFamily: "system-ui, sans-serif", padding: "3rem" }}>
          <h1>Aprobaciones</h1>
          <p>Cargando…</p>
        </main>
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
      <main style={{ fontFamily: "system-ui, sans-serif", padding: "3rem" }}>
        <h1>Aprobaciones</h1>
        <p>Inicia sesión para ver tus propuestas pendientes.</p>
      </main>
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
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "3rem", maxWidth: 900 }}>
      <h1>Aprobaciones</h1>

      {ok && (
        <p role="status" style={{ color: "#166534" }}>
          Propuesta {ok === "approved" ? "aprobada" : "rechazada"}. Quedó en auditoría.
        </p>
      )}
      {error && (
        <p role="alert" style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}

      <h2>Pendientes ({pending.length})</h2>
      {pending.length === 0 && <p>No hay propuestas pendientes.</p>}

      {pending.map((p) => (
        <section key={p.id} style={box} aria-label={`Propuesta ${p.id}`}>
          <p>
            <strong>{p.proposal_type}</strong> · {p.resource_type} {p.resource_id.slice(0, 8)} ·{" "}
            {new Date(p.created_at).toLocaleString("es")}
          </p>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cell}>Campo</th>
                <th style={cell}>Antes</th>
                <th style={cell}>Después</th>
              </tr>
            </thead>
            <tbody>
              {diffPayload(p.payload as Json).map((row) => (
                <tr key={row.field} style={row.changed ? { background: "#fefce8" } : undefined}>
                  <td style={cell}>{row.field}</td>
                  <td style={cell}>{row.before}</td>
                  <td style={cell}>{row.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <form action={decideProposal} style={{ marginTop: "0.75rem", display: "flex", gap: "0.5rem" }}>
            <input type="hidden" name="proposal_id" value={p.id} />
            <button type="submit" name="decision" value="approve">
              Aprobar
            </button>
            <button type="submit" name="decision" value="reject">
              Rechazar
            </button>
          </form>
        </section>
      ))}

      <h2>Auditoría reciente</h2>
      {audit.length === 0 ? (
        <p>Sin eventos visibles.</p>
      ) : (
        <ul>
          {audit.map((a) => (
            <li key={a.id}>
              {new Date(a.created_at).toLocaleString("es")} · {a.action} · {a.actor_type} ·{" "}
              {a.target_id?.slice(0, 8)}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
