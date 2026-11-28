import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { contactNames, crmPermissions, currentRole, searchContacts } from "@/lib/crm/queries";
import { normalizeSearchTerm, SEARCH_MAX } from "@/lib/crm/search";
import { addDays, dueBucket, todayIn, formatDay } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { opportunityTitles, TASK_COLUMNS, TASK_LIMIT, type TaskRow } from "@/lib/tasks/queries";
import { box } from "./personas/ui";
import { DoneButton, TaskFlash, TaskMeta } from "./tareas/ui";

type Props = { searchParams: Promise<{ ok?: string; error?: string; contacto?: string }> };

const SECTIONS = [
  { key: "vencida", title: "Vencidas", empty: "Nada vencido." },
  { key: "hoy", title: "Hoy", empty: "Nada para hoy." },
  { key: "proximos", title: "Próximos 7 días", empty: "Nada en los próximos 7 días." },
] as const;

// Hoy: tareas no hechas vencidas, de hoy y de los próximos 7 días (zona del perfil).
export default function HoyPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<p>Cargando…</p>}>
        <Hoy {...props} />
      </Suspense>
    </section>
  );
}

async function Hoy({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio");
  const [{ data: ws }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id").order("created_at").limit(1),
    supabase.from("profile").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  const workspaceId = ws?.[0]?.id;
  // Sin espacio, el layout ya muestra el aviso.
  if (!workspaceId) return null;

  const today = todayIn(profile?.timezone);
  const [dated, undated, role] = await Promise.all([
    supabase
      .from("task")
      .select(TASK_COLUMNS)
      .eq("workspace_id", workspaceId)
      .neq("status", "hecho")
      .lte("due_on", addDays(today, 7))
      .order("due_on")
      .order("created_at")
      .limit(TASK_LIMIT),
    supabase
      .from("task")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .neq("status", "hecho")
      .is("due_on", null),
    currentRole(supabase, workspaceId),
  ]);
  const tasks: TaskRow[] = dated.data ?? [];
  const canWrite = crmPermissions(role).canWrite;
  // Buscador de contacto para registrar una conversación (C4).
  const term = normalizeSearchTerm(sp.contacto);
  const found = canWrite && term ? await searchContacts(supabase, workspaceId, term, 1) : null;
  const [cNames, oTitles] = await Promise.all([
    contactNames(
      supabase,
      tasks.map((t) => t.contact_id),
    ),
    opportunityTitles(
      supabase,
      tasks.map((t) => t.opportunity_id),
    ),
  ]);
  const linkLabel = (t: TaskRow) =>
    (t.opportunity_id && oTitles.get(t.opportunity_id)) || (t.contact_id && cNames.get(t.contact_id)) || null;

  return (
    <>
      <h1>Hoy</h1>
      <p>{formatDay(today)}</p>
      <TaskFlash ok={sp.ok} error={sp.error} />
      {dated.error && <p role="alert">No se pudieron cargar las tareas.</p>}

      {SECTIONS.map((s) => {
        const items = tasks.filter((t) => dueBucket(t.due_on, today) === s.key);
        return (
          <div key={s.key}>
            <h2>
              {s.title} ({items.length})
            </h2>
            {items.length === 0 ? (
              <p>{s.empty}</p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0 }}>
                {items.map((t) => (
                  <li key={t.id} style={{ borderTop: "1px solid #eee", padding: "0.5rem 0" }}>
                    {canWrite && <DoneButton id={t.id} back="/espacio" />} <strong>{t.title}</strong>
                    <TaskMeta task={t} linkLabel={linkLabel(t)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      <p>
        Sin fecha: {undated.count ?? 0} · <Link href="/espacio/tareas">Ver todas las tareas</Link>
      </p>

      {canWrite && (
        <div style={box}>
          <h2>Registrar conversación</h2>
          <form action="/espacio" method="get" style={{ display: "flex", gap: "0.5rem" }}>
            <input
              name="contacto"
              aria-label="Buscar contacto"
              placeholder="Nombre, correo o empresa"
              maxLength={SEARCH_MAX}
              defaultValue={term}
            />
            <button type="submit">Buscar</button>
          </form>
          {found && found.error && <p role="alert">No se pudo buscar.</p>}
          {found && !found.error && found.rows.length === 0 && <p>Sin resultados.</p>}
          {found && found.rows.length > 0 && (
            <ul>
              {found.rows.map((c) => (
                <li key={c.id}>
                  <Link href={`/espacio/personas/${c.id}?registrar=1&from=hoy#conversaciones`}>{c.full_name}</Link>
                  {c.email && <> · {c.email}</>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
