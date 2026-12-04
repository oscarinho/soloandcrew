import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { FilterPills } from "@/components/ui/filter-pills";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { workspacePromptContext } from "@/lib/byoai/workspace-context";
import { contactNames, crmPermissions, currentRole } from "@/lib/crm/queries";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { parseMetrics } from "@/lib/tasks/metrics";
import { memberOptions, opportunityTitles, TASK_COLUMNS, TASK_LIMIT, type TaskRow } from "@/lib/tasks/queries";
import { parseTaskStatus, TASK_STATUS_LABEL, TASK_STATUSES, type TaskValue } from "@/lib/tasks/validation";
import { createTask, updateTask } from "./actions";
import { TaskPrompt } from "./byoai";
import { TaskBoard } from "./board";
import { StatusForm, TaskFields, TaskFlash, TaskMeta, TaskValueBadge, WipWarning } from "./ui";

type Params = {
  estado?: string;
  vista?: string;
  nuevo?: string;
  editar?: string;
  contacto?: string;
  oportunidad?: string;
  ok?: string;
  error?: string;
};

type Props = { searchParams: Promise<Params> };
type TaskWithValue = TaskRow & { value_tag: TaskValue | null };

export default function TareasPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<><PageHeader title="Tareas" /><p>Cargando…</p></>}>
        <Tareas {...props} />
      </Suspense>
    </section>
  );
}

function href(params: Record<string, string | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `/espacio/tareas?${s}` : "/espacio/tareas";
}

async function Tareas({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/tareas");
  const { data: ws } = await supabase.from("workspace").select("id, name").order("created_at").limit(1);
  const workspace = ws?.[0];
  if (!workspace) redirect("/espacio");
  const workspaceId = workspace.id;

  const estado = parseTaskStatus(sp.estado);
  const vista = sp.vista === "tablero" ? "tablero" : "lista";
  const contactId = parseUuid(sp.contacto);
  const opportunityId = parseUuid(sp.oportunidad);
  const role = await currentRole(supabase, workspaceId);
  const perms = crmPermissions(role);
  const editId = perms.canWrite ? parseUuid(sp.editar) : null;
  const creating = perms.canWrite && Boolean(sp.nuevo);
  const tablero = vista === "tablero" ? vista : null;
  // Volver aquí tras guardar, conservando filtro, vista y enlaces del seguimiento.
  const current = href({ estado, vista: tablero });
  const createBack = href({ estado, vista: tablero, contacto: contactId, oportunidad: opportunityId });

  let query = supabase.from("task").select(TASK_COLUMNS).eq("workspace_id", workspaceId);
  if (estado && vista === "lista") query = query.eq("status", estado);
  const [{ data, error }, metrics, promptContext] = await Promise.all([
    query.order("due_on", { ascending: true, nullsFirst: false }).order("created_at").limit(TASK_LIMIT),
    supabase.rpc("task_metrics", { p_workspace: workspaceId }),
    perms.canWrite && !creating ? workspacePromptContext(supabase, workspace) : null,
  ]);
  const tasks: TaskWithValue[] = data ?? [];

  const [members, cNames, oTitles, editing] = await Promise.all([
    creating || editId ? memberOptions(supabase, workspaceId) : Promise.resolve([]),
    contactNames(supabase, [...tasks.map((t) => t.contact_id), contactId]),
    opportunityTitles(supabase, [...tasks.map((t) => t.opportunity_id), opportunityId]),
    editId
      ? supabase
          .from("task")
          .select(TASK_COLUMNS)
          .eq("id", editId)
          .maybeSingle()
          .then((r) => r.data as TaskWithValue | null)
      : Promise.resolve(null),
  ]);
  const linkLabel = (t: TaskRow) =>
    (t.opportunity_id && oTitles.get(t.opportunity_id)) || (t.contact_id && cNames.get(t.contact_id)) || null;

  return (
    <>
      <PageHeader
        title="Tareas"
        actions={
          perms.canWrite && !creating ? (
            <Link className="button-link" href={href({ estado, vista: tablero, nuevo: "1" })}>+ Nueva tarea</Link>
          ) : undefined
        }
      />
      <TaskFlash ok={sp.ok} error={sp.error} />
      <WipWarning
        wip={parseMetrics(metrics.data)?.wip}
        className="rounded-control border border-notice-border bg-notice px-4 py-3 text-notice-foreground"
      />
      <p className="mb-3"><Link href="/espacio/tareas/indicadores" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Ver indicadores</Link></p>

      <div className="mb-4 flex flex-wrap items-start gap-3">
        <FilterPills
          label="Vista"
          className="flex-nowrap gap-0 bg-muted p-1 [&_a]:min-h-11 [&_a]:justify-center [&_a]:px-4 [&_a[aria-current=page]]:bg-primary [&_a[aria-current=page]]:font-semibold [&_a[aria-current=page]]:text-primary-foreground"
          items={[
            { key: "tablero", label: "Tablero", href: href({ vista: "tablero" }), active: vista === "tablero" },
            { key: "lista", label: "Lista", href: href({ estado }), active: vista === "lista" },
          ]}
        />
        {vista === "lista" && (
          <FilterPills
            label="Estado"
            className="border-0 bg-transparent p-0 [&_a]:min-h-11 [&_a]:rounded-full [&_a]:border [&_a]:border-border [&_a]:bg-card [&_a[aria-current=page]]:border-primary [&_a[aria-current=page]]:bg-primary [&_a[aria-current=page]]:text-primary-foreground"
            items={[
              { key: "todas", label: "Todas", href: href({}), active: !estado },
              ...TASK_STATUSES.map((s) => ({ key: s, label: TASK_STATUS_LABEL[s], href: href({ estado: s }), active: estado === s })),
            ]}
          />
        )}
      </div>

      {promptContext !== null && <div className="mb-4"><TaskPrompt context={promptContext} /></div>}

      {creating && (
        <form action={createTask} className="form-card">
          <h2>{contactId || opportunityId ? "Nuevo seguimiento" : "Nueva tarea"}</h2>
          {(contactId || opportunityId) && (
            <p>
              Para:{" "}
              {(opportunityId && oTitles.get(opportunityId)) ||
                (contactId && cNames.get(contactId)) ||
                "registro enlazado"}
            </p>
          )}
          <input type="hidden" name="back" value={createBack} />
          {contactId && <input type="hidden" name="contact_id" value={contactId} />}
          {opportunityId && <input type="hidden" name="opportunity_id" value={opportunityId} />}
          <TaskFields members={members} />
          <Button type="submit">Crear</Button> <Link href={current} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
        </form>
      )}

      {editing && (
        <form action={updateTask} className="form-card">
          <h2>Editar tarea</h2>
          <input type="hidden" name="id" value={editing.id} />
          <input type="hidden" name="back" value={current} />
          <TaskFields members={members} values={editing} />
          <Button type="submit">Guardar</Button> <Link href={current} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
        </form>
      )}

      {error && <ErrorState />}
      {!error && tasks.length === 0 && (vista === "lista" || !estado) && (
        <Card>
          {estado ? <EmptyState title="No hay tareas." /> : (
            <EmptyState title="No hay tareas."
              description="Aquí van las cosas que tienes que hacer, con su valor: vende, construye o mantiene."
              action={perms.canWrite && !creating && (
                <Link className="button-link" href={href({ vista: tablero, nuevo: "1" })}>Crear mi primera tarea</Link>
              )} />
          )}
        </Card>
      )}
      {tasks.length >= TASK_LIMIT && <p>Se muestran las primeras {TASK_LIMIT} tareas.</p>}

      {vista === "lista" ? (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card shadow-card empty:hidden">
          {tasks.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="wrap-anywhere">{t.title}</strong>
                  <Badge>{TASK_STATUS_LABEL[t.status]}</Badge>
                  <TaskValueBadge value={t.value_tag} />
                </div>
                <div className="mt-0.5 text-sm text-muted-foreground"><TaskMeta task={t} linkLabel={linkLabel(t)} /></div>
              </div>
              {perms.canWrite && (
                <div className="flex flex-wrap items-center gap-3">
                  <StatusForm task={t} back={current} /> <Link href={href({ estado, editar: t.id })} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Editar</Link>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !error && (tasks.length > 0 || estado) && <TaskBoard
          tasks={tasks}
          estado={estado}
          canWrite={perms.canWrite}
          back={current}
          statusHref={(status) => href({ vista: "tablero", estado: status })}
          editHref={(id) => href({ vista: "tablero", estado, editar: id })}
          linkLabel={linkLabel}
          members={members}
        />
      )}
    </>
  );
}
