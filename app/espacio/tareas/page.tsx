import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { contactNames, crmPermissions, currentRole } from "@/lib/crm/queries";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { memberOptions, opportunityTitles, TASK_COLUMNS, TASK_LIMIT, type TaskRow } from "@/lib/tasks/queries";
import { parseTaskStatus, TASK_STATUS_LABEL, TASK_STATUSES } from "@/lib/tasks/validation";
import { box } from "../personas/ui";
import { createTask, updateTask } from "./actions";
import { StatusForm, TaskFields, TaskFlash, TaskMeta } from "./ui";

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

export default function TareasPage(props: Props) {
  return (
    <section>
      <h1>Tareas</h1>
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
  const { data: ws } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = ws?.[0]?.id;
  if (!workspaceId) redirect("/espacio");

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
  const { data, error } = await query
    .order("due_on", { ascending: true, nullsFirst: false })
    .order("created_at")
    .limit(TASK_LIMIT);
  const tasks: TaskRow[] = data ?? [];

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
          .then((r) => r.data as TaskRow | null)
      : Promise.resolve(null),
  ]);
  const linkLabel = (t: TaskRow) =>
    (t.opportunity_id && oTitles.get(t.opportunity_id)) || (t.contact_id && cNames.get(t.contact_id)) || null;

  return (
    <>
      <TaskFlash ok={sp.ok} error={sp.error} />

      <nav style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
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
      </nav>

      {perms.canWrite &&
        (creating ? (
          <form action={createTask} style={box}>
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
            <button type="submit">Crear</button> <Link href={current}>Cancelar</Link>
          </form>
        ) : (
          <p>
            <Link href={href({ estado, vista: tablero, nuevo: "1" })}>+ Nueva tarea</Link>
          </p>
        ))}

      {editing && (
        <form action={updateTask} style={box}>
          <h2>Editar tarea</h2>
          <input type="hidden" name="id" value={editing.id} />
          <input type="hidden" name="back" value={current} />
          <TaskFields members={members} values={editing} />
          <button type="submit">Guardar</button> <Link href={current}>Cancelar</Link>
        </form>
      )}

      {error && <p role="alert">No se pudieron cargar las tareas.</p>}
      {!error && tasks.length === 0 && <p>No hay tareas.</p>}
      {tasks.length >= TASK_LIMIT && <p>Se muestran las primeras {TASK_LIMIT} tareas.</p>}

      {vista === "lista" ? (
        <ul style={{ listStyle: "none", padding: 0 }}>
          {tasks.map((t) => (
            <li key={t.id} style={{ borderTop: "1px solid #eee", padding: "0.5rem 0" }}>
              <strong>{t.title}</strong> · {TASK_STATUS_LABEL[t.status]}
              <TaskMeta task={t} linkLabel={linkLabel(t)} />
              {perms.canWrite && (
                <div style={{ marginTop: "0.25rem" }}>
                  <StatusForm task={t} back={current} /> <Link href={href({ estado, editar: t.id })}>Editar</Link>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${TASK_STATUSES.length}, minmax(200px, 1fr))`,
            gap: "0.75rem",
            overflowX: "auto",
          }}
        >
          {TASK_STATUSES.map((s) => {
            const items = tasks.filter((t) => t.status === s);
            return (
              <div key={s} style={{ background: "#f7f7f7", borderRadius: 8, padding: "0.5rem" }}>
                <h2 style={{ fontSize: "1rem" }}>
                  {TASK_STATUS_LABEL[s]} ({items.length})
                </h2>
                {items.map((t) => (
                  <article key={t.id} style={{ ...box, background: "#fff", padding: "0.5rem", marginBottom: "0.5rem" }}>
                    <strong>{t.title}</strong>
                    <div>
                      <TaskMeta task={t} linkLabel={linkLabel(t)} />
                    </div>
                    {perms.canWrite && (
                      <div style={{ marginTop: "0.25rem" }}>
                        <StatusForm task={t} back={current} />{" "}
                        <Link href={href({ vista: "tablero", editar: t.id })}>Editar</Link>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
