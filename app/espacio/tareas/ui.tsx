import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
// Piezas compartidas de tareas (Hoy, /espacio/tareas y fichas). Estilos simples.
import Link from "next/link";
import { cn } from "@/lib/cn";
import { NAME_MAX, TEXT_MAX } from "@/lib/crm/validation";
import { formatDay } from "@/lib/dates";
import { taskLinkHref, type TaskRow } from "@/lib/tasks/queries";
import { wipState, type TaskMetrics } from "@/lib/tasks/metrics";
import { TASK_STATUS_LABEL, TASK_STATUSES, TASK_VALUE_LABEL, TASK_VALUES, type TaskStatus, type TaskValue } from "@/lib/tasks/validation";
import { setTaskStatus } from "./actions";

export const TASK_OK: Record<string, string> = {
  tarea: "Tarea guardada.",
  hecha: "Tarea marcada como hecha.",
  estado: "Estado actualizado.",
  conversacion: "Conversación registrada.",
};

export function TaskFlash({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {ok && TASK_OK[ok] && <p role="status" className="notice-success">{TASK_OK[ok]}</p>}
      {error && (
        <p role="alert" className="notice-error">
          {error}
        </p>
      )}
    </>
  );
}

export function WipWarning({
  wip,
  showLink = false,
  className,
}: {
  wip: TaskMetrics["wip"] | undefined;
  showLink?: boolean;
  className?: string;
}) {
  if (!wip || wipState(wip.in_progress, wip.limit) !== "excedido") return null;
  return (
    <p role="status" className={cn("mb-4 flex flex-wrap items-center gap-2 text-sm", className)}>
      Tienes {wip.in_progress} tareas en curso (tu límite es {wip.limit}).{" "}
      {showLink && <Link href="/espacio/tareas/indicadores" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Ver indicadores</Link>}
    </p>
  );
}

export function TaskValueBadge({ value }: { value: TaskValue | null }) {
  return value && <Badge>{TASK_VALUE_LABEL[value]}</Badge>;
}

export function TaskFields({
  members,
  values,
}: {
  members: { id: string; label: string }[];
  values?: Pick<TaskRow, "title" | "notes" | "status" | "due_on" | "assignee_membership_id"> & { value_tag: TaskValue | null };
}) {
  return (
    <>
      <label className="field-stack">
        Título
        <Input name="title" required maxLength={NAME_MAX} defaultValue={values?.title} />
      </label>
      <label className="field-stack">
        Fecha
        <Input name="due_on" type="date" defaultValue={values?.due_on ?? ""} />
      </label>
      <label className="field-stack">
        Estado
        <Select name="status" defaultValue={values?.status ?? "pendiente"}>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {TASK_STATUS_LABEL[s]}
            </option>
          ))}
        </Select>
      </label>
      <label className="field-stack">
        Valor
        <Select name="value_tag" defaultValue={values?.value_tag ?? ""}>
          <option value="">Sin valor</option>
          {TASK_VALUES.map((tag) => (
            <option key={tag} value={tag}>{TASK_VALUE_LABEL[tag]}</option>
          ))}
        </Select>
      </label>
      {/* Solo owner y employee leen las membresías; sin opciones no se envía el campo. */}
      {members.length > 0 && (
        <label className="field-stack">
          Responsable
          <Select name="assignee_membership_id" defaultValue={values?.assignee_membership_id ?? ""}>
            <option value="">Sin responsable</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
        </label>
      )}
      <label className="field-stack">
        Notas
        <Textarea name="notes" maxLength={TEXT_MAX} rows={3} defaultValue={values?.notes ?? ""} />
      </label>
    </>
  );
}

type StatusControl =
  | { task: Pick<TaskRow, "id" | "status">; back: string; quick?: never }
  | { task: Pick<TaskRow, "id">; back: string; quick: { status: TaskStatus; label: string } };

export function StatusForm(props: StatusControl) {
  const { task, back, quick } = props;
  return (
    <form action={setTaskStatus} className={quick ? "inline" : "flex flex-wrap items-center gap-1.5"}>
      <input type="hidden" name="id" value={task.id} />
      <input type="hidden" name="back" value={back} />
      {props.quick ? (
        <>
          <input type="hidden" name="status" value={props.quick.status} />
          <Button type="submit" variant="secondary" size="sm" className="shrink-0 whitespace-nowrap">{props.quick.label}</Button>
        </>
      ) : (
        <>
          <Select name="status" defaultValue={props.task.status} aria-label="Estado" className="min-h-11 w-auto py-1">
            {TASK_STATUSES.map((status) => (
              <option key={status} value={status}>{TASK_STATUS_LABEL[status]}</option>
            ))}
          </Select>
          <Button type="submit" variant="secondary">Cambiar</Button>
        </>
      )}
    </form>
  );
}

export function DoneButton({ id, back, label = "Hecha" }: { id: string; back: string; label?: string }) {
  return <StatusForm task={{ id }} back={back} quick={{ status: "hecho", label }} />;
}

// Fecha y enlace al contacto u oportunidad del seguimiento.
export function TaskMeta({ task, linkLabel }: { task: TaskRow; linkLabel?: string | null }) {
  const href = taskLinkHref(task);
  return (
    <>
      {task.due_on && (
        <>
          {" "}
          · <time dateTime={task.due_on}>{formatDay(task.due_on)}</time>
        </>
      )}
      {href && (
        <>
          {" "}
          · <Link href={href}>{linkLabel || "Ver ficha"}</Link>
        </>
      )}
    </>
  );
}
