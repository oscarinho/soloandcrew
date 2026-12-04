import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FilterPills } from "@/components/ui/filter-pills";
import { cn } from "@/lib/cn";
import { formatDay, todayIn } from "@/lib/dates";
import { groupTasksByStatus, taskIsOverdue } from "@/lib/tasks/presentation";
import { taskLinkHref, type TaskRow } from "@/lib/tasks/queries";
import { TASK_STATUSES, TASK_STATUS_LABEL, type TaskStatus, type TaskValue } from "@/lib/tasks/validation";
import { DoneButton, StatusForm, TaskValueBadge } from "./ui";

type BoardTask = TaskRow & { value_tag: TaskValue | null };

type TaskBoardProps = {
  tasks: BoardTask[];
  estado: TaskStatus | null;
  canWrite: boolean;
  back: string;
  statusHref: (status: TaskStatus) => string;
  editHref: (id: string) => string;
  linkLabel: (task: TaskRow) => string | null;
  members: { id: string; label: string }[];
};

export function TaskBoard({ tasks, estado, canWrite, back, statusHref, editHref, linkLabel, members }: TaskBoardProps) {
  const columns = groupTasksByStatus(tasks);
  const active = estado ?? "pendiente";
  const responsibleNames = new Map(members.map(({ id, label }) => [id, label]));
  const today = todayIn(undefined);

  return (
    <div className="min-w-0 space-y-3">
      <FilterPills
        label="Estado del tablero"
        items={TASK_STATUSES.map((status) => ({
          key: status,
          label: TASK_STATUS_LABEL[status] + " · " + columns[status].length,
          href: statusHref(status),
          active: active === status,
        }))}
        className="w-full border-0 bg-transparent p-0 [&_a]:min-h-11 [&_a]:rounded-full [&_a]:border [&_a]:border-border [&_a]:bg-card [&_a[aria-current=page]]:border-primary [&_a[aria-current=page]]:bg-primary [&_a[aria-current=page]]:text-primary-foreground lg:hidden"
      />
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-3">
        {TASK_STATUSES.map((status) => (
          <section
            key={status}
            aria-labelledby={"tablero-" + status}
            className={cn("min-w-0 space-y-3 rounded-card bg-muted p-3 sm:p-4", status !== active && "hidden lg:block")}
          >
            <header className="flex items-center justify-between gap-2 px-1">
              <h2 id={"tablero-" + status}>{TASK_STATUS_LABEL[status]}</h2>
              <Badge className="bg-card">{columns[status].length}</Badge>
            </header>
            {columns[status].length === 0 && <p className="px-1 pb-2 text-sm text-muted-foreground">No hay tareas en este estado.</p>}
            {columns[status].length > 0 && (
              <ul className="grid gap-3">
                {columns[status].map((task) => {
                  const related = linkLabel(task);
                  const hasCompany = task.company_id && !task.opportunity_id;
                  const relatedHref = taskLinkHref(task);
                  const assignee = task.assignee_membership_id;
                  const responsible = assignee ? responsibleNames.get(assignee) : null;
                  return (
                    <li key={task.id} className="min-w-0">
                      <Card className="space-y-2.5 p-3 text-sm wrap-anywhere">
                        <h3 className="leading-snug">{task.title}</h3>
                        {(relatedHref || hasCompany || task.value_tag) && (
                          <div className="flex flex-wrap items-center gap-2">
                            {relatedHref && (
                              <Link href={relatedHref} className="inline-flex min-h-11 min-w-0 items-center text-xs font-semibold">
                                {related ?? "Ver ficha"}
                              </Link>
                            )}
                            {hasCompany && <Badge>Empresa vinculada</Badge>}
                            <TaskValueBadge value={task.value_tag} />
                          </div>
                        )}
                        <dl className="space-y-1 text-xs text-muted-foreground">
                          <div className="flex flex-wrap gap-x-1">
                            <dt>Vence</dt>
                            <dd>
                              {task.due_on ? (
                                <time dateTime={task.due_on} className={taskIsOverdue(task, today) ? "font-semibold text-destructive" : undefined}>
                                  {formatDay(task.due_on)}
                                </time>
                              ) : "Sin fecha"}
                            </dd>
                          </div>
                          <div className="flex flex-wrap gap-x-1">
                            <dt>Responsable</dt>
                            <dd>{responsible ?? (assignee ? "Asignado" : "Sin asignar")}</dd>
                          </div>
                        </dl>
                        {canWrite && (
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2 [&_button]:min-h-11">
                            {status === "en_curso" ? <DoneButton id={task.id} back={back} label="Marcar hecha" /> : (
                              <StatusForm
                                task={task}
                                back={back}
                                quick={status === "pendiente" ? { status: "en_curso", label: "Empezar" } : { status: "pendiente", label: "Reabrir" }}
                              />
                            )}
                            <Link href={editHref(task.id)} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Editar</Link>
                          </div>
                        )}
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
