import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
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
      <PageHeader title="Tareas" />
      <Suspense fallback={<p>Cargando…</p>}>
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
      <TaskFlash ok={sp.ok} error={sp.error} />
      <WipWarning wip={parseMetrics(metrics.data)?.wip} />
      <p className="mb-4"><Link href="/espacio/tareas/indicadores">Ver indicadores</Link></p>

      <Tabs aria-label="Filtros de tareas" className="mb-4">
        <span>
          Vista: {vista === "lista" ? <strong>Lista</strong> : <Link href={href({ estado })}>Lista</Link>} ·{" "}
          {vista === "tablero" ? <strong>Tablero</strong> : <Link href={href({ vista: "tablero" })}>Tablero</Link>}
        </span>
        {vista === "lista" && (
          <span>
            Estado: {estado ? <Link href={href({})}>Todas</Link> : <strong>Todas</strong>}
            {TASK_STATUSES.map((s) => (
              <span key={s}>
                {" · "}
                {estado === s ? (
                  <strong>{TASK_STATUS_LABEL[s]}</strong>
                ) : (
                  <Link href={href({ estado: s })}>{TASK_STATUS_LABEL[s]}</Link>
                )}
              </span>
            ))}
          </span>
        )}
      </Tabs>

      {promptContext !== null && <div className="mb-4"><TaskPrompt context={promptContext} /></div>}

      {perms.canWrite &&
        (creating ? (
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
            <Button type="submit">Crear</Button> <Link href={current}>Cancelar</Link>
          </form>
        ) : (
          <p>
            <Link className="button-link mb-4" href={href({ estado, vista: tablero, nuevo: "1" })}>+ Nueva tarea</Link>
          </p>
        ))}

      {editing && (
        <form action={updateTask} className="form-card">
          <h2>Editar tarea</h2>
          <input type="hidden" name="id" value={editing.id} />
          <input type="hidden" name="back" value={current} />
          <TaskFields members={members} values={editing} />
          <Button type="submit">Guardar</Button> <Link href={current}>Cancelar</Link>
        </form>
      )}

      {error && <ErrorState />}
      {!error && tasks.length === 0 && <Card><EmptyState title="No hay tareas." /></Card>}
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
                  <StatusForm task={t} back={current} /> <Link href={href({ estado, editar: t.id })}>Editar</Link>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div
          className="task-scroll"
        >
          {TASK_STATUSES.map((s) => {
            const items = tasks.filter((t) => t.status === s);
            return (
              <div key={s} className="grid content-start gap-2 rounded-card bg-muted p-3">
                <h2 className="text-sm">
                  {TASK_STATUS_LABEL[s]} ({items.length})
                </h2>
                {items.map((t) => (
                  <Card key={t.id} className="space-y-1 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{t.title}</strong>
                      <TaskValueBadge value={t.value_tag} />
                    </div>
                    <div className="text-sm text-muted-foreground"><TaskMeta task={t} linkLabel={linkLabel(t)} /></div>
                    {perms.canWrite && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <StatusForm task={t} back={current} />{" "}
                        <Link href={href({ vista: "tablero", editar: t.id })}>Editar</Link>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
