import { CalendarDays, ClipboardCheck, Clock3, Plus, Search, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { decideProposal } from "@/app/aprobaciones/actions";
import { proposalTypeLabel } from "@/lib/approvals/labels";
import { plannedLabel, safeTimezone, zonedDayBounds } from "@/lib/content/time";
import { CONTENT_STATUS_LABEL, type ContentStatus } from "@/lib/content/validation";
import { contactNames, crmPermissions, currentRole, searchContacts } from "@/lib/crm/queries";
import { normalizeSearchTerm, SEARCH_MAX } from "@/lib/crm/search";
import { addDays, dueBucket, todayIn, formatDay } from "@/lib/dates";
import { proposalTitle } from "@/lib/hoy/proposals";
import { pickFollowUps, pickImportant } from "@/lib/hoy/tasks";
import { createClient } from "@/lib/supabase/server";
import { parseMetrics } from "@/lib/tasks/metrics";
import { opportunityTitles, TASK_COLUMNS, TASK_LIMIT, type TaskRow } from "@/lib/tasks/queries";
import { DoneButton, TaskFlash, TaskMeta, TaskValueBadge, WipWarning } from "./tareas/ui";

type Props = { searchParams: Promise<{ ok?: string; error?: string; contacto?: string }> };

const SECTIONS = [
  { key: "vencida", icon: Clock3, variant: "alert", title: "Vencidas", empty: "Nada vencido." },
  { key: "hoy", icon: Sun, variant: "primary", title: "Hoy", empty: "Nada para hoy." },
  { key: "proximos", icon: CalendarDays, variant: "muted", title: "Próximos 7 días", empty: "Nada en los próximos 7 días." },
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
  const pieceBounds = zonedDayBounds(today, addDays(today, 7), safeTimezone(profile?.timezone));
  const [dated, undated, role, pieces, metrics, proposals, linked] = await Promise.all([
    supabase
      .from("task")
      .select(`${TASK_COLUMNS}, created_at`)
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
    // E1: contenido sin publicar planificado para hoy y los próximos 7 días.
    supabase
      .from("content_piece")
      .select("id, title, status, planned_for")
      .eq("workspace_id", workspaceId)
      .neq("status", "publicado")
      .gte("planned_for", pieceBounds.start)
      .lt("planned_for", pieceBounds.end)
      .order("planned_for")
      .limit(TASK_LIMIT),
    supabase.rpc("task_metrics", { p_workspace: workspaceId }),
    supabase.from("change_proposal").select("id, proposal_type, payload, created_at", { count: "exact" })
      .eq("workspace_id", workspaceId).eq("status", "pending").order("created_at").order("id").limit(3),
    supabase.from("task").select(`${TASK_COLUMNS}, created_at`)
      .eq("workspace_id", workspaceId).neq("status", "hecho")
      .or("contact_id.not.is.null,opportunity_id.not.is.null")
      .order("due_on", { nullsFirst: false }).order("created_at").order("id").limit(3),
  ]);
  const tasks = dated.data ?? [];
  const followUps = pickFollowUps(linked.data ?? []);
  const used = new Set(followUps.map(({ id }) => id));
  const important = pickImportant(tasks, today, 3, used);
  important.forEach(({ id }) => used.add(id));
  const labeledTasks = [...tasks, ...followUps];
  const pending = proposals.data ?? [];
  const pendingCount = proposals.count ?? 0;
  const plannedPieces: { id: string; title: string; status: ContentStatus; planned_for: string | null }[] =
    pieces.data ?? [];
  const canWrite = crmPermissions(role).canWrite;
  // Buscador de contacto para registrar una conversación (C4).
  const term = normalizeSearchTerm(sp.contacto);
  const found = canWrite && term ? await searchContacts(supabase, workspaceId, term, 1) : null;
  const [cNames, oTitles] = await Promise.all([
    contactNames(
      supabase,
      labeledTasks.map((t) => t.contact_id),
    ),
    opportunityTitles(
      supabase,
      labeledTasks.map((t) => t.opportunity_id),
    ),
  ]);
  let noWork = false;
  if (!dated.error && !undated.error && !linked.error && !pieces.error && !proposals.error &&
      !tasks.length && !undated.count && !followUps.length && !plannedPieces.length && !pending.length) {
    const [nextTasks, laterContent] = await Promise.all([
      supabase.from("task").select("id").eq("workspace_id", workspaceId).neq("status", "hecho")
        .gt("due_on", addDays(today, 7)).limit(1),
      supabase.from("content_piece").select("id").eq("workspace_id", workspaceId).neq("status", "publicado")
        .gte("planned_for", pieceBounds.end).limit(1),
    ]);
    noWork = !nextTasks.error && !laterContent.error && !nextTasks.data?.length && !laterContent.data?.length;
  }
  const buckets = SECTIONS.map((section) => ({
    ...section,
    items: tasks.filter((task) => !used.has(task.id) && dueBucket(task.due_on, today) === section.key),
  }));

  const linkLabel = (t: TaskRow) =>
    (t.opportunity_id && oTitles.get(t.opportunity_id)) || (t.contact_id && cNames.get(t.contact_id)) || null;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-border pb-5">
        <div>
          <time dateTime={today} className="text-sm text-muted-foreground">{formatDay(today)}</time>
          <h1 className="mt-1">Hoy</h1>
        </div>
        {canWrite && (
          <Link className="button-link" href="/espacio/tareas?nuevo=1">
            <Plus size={17} aria-hidden="true" />
            Nueva tarea
          </Link>
        )}
      </header>

      <WipWarning wip={parseMetrics(metrics.data)?.wip} showLink />
      <TaskFlash ok={sp.ok} error={sp.error} />
      {dated.error && <ErrorState />}

      <section aria-labelledby="hoy-propuestas" className="space-y-3 rounded-card border border-primary bg-notice p-4 text-notice-foreground sm:p-5">
        <h2 id="hoy-propuestas" className="flex items-center gap-2 font-display text-2xl">
          <ClipboardCheck size={22} className="shrink-0" aria-hidden="true" /> Tu agente propone
        </h2>
        {proposals.error ? <p role="alert">No se pudieron cargar las propuestas.</p> : pending.length ? (
          <ul className="divide-y divide-notice-border border-t border-notice-border">
            {pending.map((proposal) => (
              <li key={proposal.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 wrap-anywhere">
                  <strong>{proposalTitle(proposal.payload)}</strong>
                  <p className="text-sm">{proposalTypeLabel(proposal.proposal_type)} ·{" "}
                    <time dateTime={proposal.created_at}>
                      {new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeZone: safeTimezone(profile?.timezone) }).format(new Date(proposal.created_at))}
                    </time>
                  </p>
                </div>
                {role === "owner" ? (
                  <form action={decideProposal} className="flex flex-wrap gap-2">
                    <input type="hidden" name="proposal_id" value={proposal.id} />
                    <Button type="submit" name="decision" value="approve">Aprobar</Button>
                    <Button type="submit" name="decision" value="reject" variant="secondary">Rechazar</Button>
                  </form>
                ) : <Link href="/aprobaciones" className="button-link">Revisar</Link>}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p>Aquí aparecerán las tareas, borradores e ideas que proponga tu agente. Tú decides.</p>
            {canWrite && <Link href="/espacio/ajustes/conexiones" className="button-link">Conectar un agente</Link>}
          </>
        )}
        {pendingCount > 3 && <Link href="/aprobaciones" className="button-link">Ver las {pendingCount} en Aprobaciones →</Link>}
      </section>

      {noWork ? (
        <Card><EmptyState title="Aquí verás lo que importa cada día"
          description="Las tareas y seguimientos de tu espacio aparecerán aquí."
          action={canWrite && <Link className="button-link" href="/espacio/tareas?nuevo=1">Crear mi primera tarea</Link>} /></Card>
      ) : (
        <>
          <Card aria-labelledby="hoy-seguimientos" className="space-y-2 px-4 py-3 sm:px-5">
            <h2 id="hoy-seguimientos">Seguimientos con personas</h2>
            {linked.error ? <p role="alert">No se pudieron cargar los seguimientos.</p> : followUps.length ? (
              <ul className="divide-y divide-border border-t border-border">
                {followUps.map((task) => <TaskLine key={task.id} task={task} linkLabel={linkLabel(task)} />)}
              </ul>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">Sin seguimientos pendientes.</p>
                {canWrite && <Link href="#hoy-conversacion" className="button-link">Registrar conversación</Link>}
              </>
            )}
            <Link href="/espacio/tareas" className="button-link">Ver todos →</Link>
          </Card>

          <Card aria-labelledby="hoy-importante" className="space-y-2 px-4 py-3 sm:px-5">
            <h2 id="hoy-importante">Lo importante hoy</h2>
            {important.length ? (
              <ul className="divide-y divide-border border-t border-border">
                {important.map((task) => <TaskLine key={task.id} task={task} linkLabel={linkLabel(task)} canWrite={canWrite} />)}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Nada urgente hoy.</p>}
          </Card>
        </>
      )}

      {canWrite && (
        <Card aria-labelledby="hoy-conversacion" className="space-y-2.5 p-4 sm:p-5">
          <h2 id="hoy-conversacion">Registrar conversación</h2>
          <form action="/espacio" method="get" className="flex w-full items-center gap-2">
            <Input
              name="contacto"
              aria-label="Buscar contacto"
              placeholder="Nombre, correo o empresa"
              maxLength={SEARCH_MAX}
              defaultValue={term}
              className="min-w-0 min-h-11 flex-1"
            />
            <Button type="submit" variant="secondary"><Search size={16} aria-hidden="true" /> Buscar</Button>
          </form>
          {found?.error && <p role="alert">No se pudo buscar.</p>}
          {found && !found.error && found.rows.length === 0 && <p>Sin resultados.</p>}
          {found && !found.error && found.rows.length > 0 && (
            <ul className="divide-y divide-border">
              {found.rows.map((contact) => (
                <li key={contact.id} className="flex flex-wrap items-center gap-x-2 text-sm">
                  <Link href={`/espacio/personas/${contact.id}?registrar=1&from=hoy#conversaciones`} className="inline-flex min-h-11 items-center">
                    {contact.full_name}
                  </Link>
                  {contact.email && <span className="text-muted-foreground">{contact.email}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-3">
          {!dated.error && buckets.map((section) => (
            <Card key={section.key} aria-labelledby={`hoy-${section.key}`} className="px-4 py-3 sm:px-5">
              <div className="flex items-center justify-between gap-3 pb-2">
                <h2 id={`hoy-${section.key}`} className={`flex items-center gap-2 ${section.key === "vencida" ? "text-destructive" : ""}`}>
                  <section.icon size={18} className={section.key === "vencida" ? undefined : "text-primary"} aria-hidden="true" />
                  {section.title}
                </h2>
                <Badge variant={section.variant}>{section.items.length}</Badge>
              </div>
              {section.items.length === 0 ? (
                <p className="border-t border-border py-3 text-sm text-muted-foreground">{section.empty}</p>
              ) : (
                <ul className="divide-y divide-border border-t border-border">
                  {section.items.map((task) => (
                    <TaskLine key={task.id} task={task} linkLabel={linkLabel(task)} canWrite={canWrite} />
                  ))}
                </ul>
              )}
            </Card>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <Badge>Sin fecha: {undated.count ?? 0}</Badge>
            <Link href="/espacio/tareas" className="button-link">Ver todas las tareas →</Link>
          </div>
        </div>

        <Card aria-labelledby="hoy-contenido" className="px-4 py-3 sm:px-5">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
            <h2 id="hoy-contenido">Contenido programado</h2>
            <Link href="/espacio/contenido" className="button-link shrink-0">
              Ver todo
            </Link>
          </div>
          {pieces.error && <p role="alert" className="border-t border-border py-3 text-sm text-destructive">No se pudo cargar el contenido.</p>}
          {!pieces.error && (!plannedPieces.length ? (
            <p className="border-t border-border py-3 text-sm text-muted-foreground">Nada planificado para los próximos 7 días.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {plannedPieces.map((piece) => (
                <li key={piece.id} className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-3 py-1">
                  <Link
                    href={`/espacio/contenido?editar=${piece.id}`}
                    className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-sm font-semibold wrap-anywhere"
                  >
                    {piece.title}
                    <time dateTime={piece.planned_for ?? undefined} className="text-xs font-normal text-muted-foreground">
                      {plannedLabel(piece.planned_for, profile?.timezone)}
                    </time>
                  </Link>
                  <Badge variant={piece.status === "aprobado" ? "primary" : piece.status === "revision" ? "soon" : "muted"}>
                    {CONTENT_STATUS_LABEL[piece.status]}
                  </Badge>
                </li>
              ))}
            </ul>
          ))}
        </Card>
      </div>
    </div>
  );
}


function TaskLine({ task, linkLabel, canWrite }: {
  task: TaskRow & { value_tag: Parameters<typeof TaskValueBadge>[0]["value"] };
  linkLabel: string | null;
  canWrite?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
      <div className="min-w-0 flex-1 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm">{task.title}</strong>
          <TaskValueBadge value={task.value_tag} />
        </div>
        <div className="text-xs text-muted-foreground"><TaskMeta task={task} linkLabel={linkLabel} /></div>
      </div>
      {canWrite && <div className="shrink-0 [&_button]:min-h-11 [&_button]:min-w-11"><DoneButton id={task.id} back="/espacio" /></div>}
    </li>
  );
}
