import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
// Piezas compartidas de tareas (Hoy, /espacio/tareas y fichas). Estilos simples.
import Link from "next/link";
import { NAME_MAX, TEXT_MAX } from "@/lib/crm/validation";
import { formatDay } from "@/lib/dates";
import { taskLinkHref, type TaskRow } from "@/lib/tasks/queries";
import { TASK_STATUS_LABEL, TASK_STATUSES } from "@/lib/tasks/validation";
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

export function TaskFields({
  members,
  values,
}: {
  members: { id: string; label: string }[];
  values?: Pick<TaskRow, "title" | "notes" | "status" | "due_on" | "assignee_membership_id">;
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

export function StatusForm({ task, back }: { task: Pick<TaskRow, "id" | "status">; back: string }) {
  return (
    <form action={setTaskStatus} className="inline-flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={task.id} />
      <input type="hidden" name="back" value={back} />
      <Select name="status" defaultValue={task.status} aria-label="Estado" className="min-h-8 w-auto py-1">
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {TASK_STATUS_LABEL[s]}
          </option>
        ))}
      </Select>
      <Button type="submit" variant="secondary" size="sm">Cambiar</Button>
    </form>
  );
}

export function DoneButton({ id, back }: { id: string; back: string }) {
  return (
    <form action={setTaskStatus} className="inline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value="hecho" />
      <input type="hidden" name="back" value={back} />
      <Button type="submit" variant="secondary" size="sm" className="shrink-0 whitespace-nowrap">Hecha</Button>
    </form>
  );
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
