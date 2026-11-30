import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatDay } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { parseMetrics, valueShare, wipState } from "@/lib/tasks/metrics";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

const wipBadge = {
  ok: { label: "Por debajo del límite", variant: "muted" },
  al_limite: { label: "Al límite", variant: "primary" },
  excedido: { label: "Límite superado", variant: "alert" },
} as const;

const decimal = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

export default function IndicadoresPage() {
  return (
    <section>
      <PageHeader title="Indicadores" />
      <p className="mb-4"><Link href="/espacio/tareas">Volver a Tareas</Link></p>
      <Suspense fallback={<p>Cargando…</p>}>
        <Indicadores />
      </Suspense>
    </section>
  );
}

async function Indicadores() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/tareas/indicadores");

  const { data: workspaces, error: workspaceError } = await supabase
    .from("workspace").select("id").order("created_at").limit(1);
  if (workspaceError) return <ErrorState />;
  const workspace = workspaces?.[0];
  if (!workspace) redirect("/espacio");

  const { data, error } = await supabase.rpc("task_metrics", { p_workspace: workspace.id });
  const metrics = parseMetrics(data);
  if (error || !metrics) return <ErrorState />;

  const { throughput, cycle_days: cycle, wip, value_4w: value } = metrics;
  const maxDone = Math.max(...throughput.map((week) => week.done));
  const badge = wipBadge[wipState(wip.in_progress, wip.limit)];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {maxDone === 0 && (
        <div className="sm:col-span-2">
          <EmptyState title="Termina tu primera tarea para ver indicadores" />
        </div>
      )}
      <Card className="space-y-3 p-4">
        <h2>Terminadas por semana</h2>
        <ul className="space-y-2 text-sm">
          {throughput.map(({ week_start, done }) => (
            <li key={week_start} className="flex items-center gap-3">
              <time className="shrink-0" dateTime={week_start}>{formatDay(week_start)}</time>
              <div className="h-2 flex-1 overflow-hidden rounded bg-muted" aria-hidden="true">
                <div className="h-full bg-primary" style={{ width: `${maxDone ? (100 * done) / maxDone : 0}%` }} />
              </div>
              <span className="w-8 shrink-0 text-right">{done}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="space-y-3 p-4">
        <h2>Tiempo de ciclo</h2>
        {cycle ? (
          <>
            <dl className="grid grid-cols-2 gap-2">
              <div><dt>Mediana</dt><dd>{decimal.format(cycle.median)} días</dd></div>
              <div><dt>Percentil 85</dt><dd>{decimal.format(cycle.p85)} días</dd></div>
            </dl>
            <p className="text-sm text-muted-foreground">sobre {cycle.n} tareas</p>
          </>
        ) : <p>Sin tareas terminadas en el período.</p>}
      </Card>
      <Card className="space-y-3 p-4">
        <h2>En curso</h2>
        <p>{wip.in_progress} de {wip.limit}</p>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </Card>
      <Card className="space-y-3 p-4">
        <h2>Valor (4 semanas)</h2>
        <p>{decimal.format(valueShare(value))} % vende</p>
        <dl className="grid grid-cols-2 gap-2">
          <div><dt>Vende</dt><dd>{value.vende}</dd></div>
          <div><dt>Construye</dt><dd>{value.construye}</dd></div>
          <div><dt>Mantiene</dt><dd>{value.mantiene}</dd></div>
          <div><dt>Sin valor</dt><dd>{value.sin_valor}</dd></div>
        </dl>
      </Card>
    </div>
  );
}
