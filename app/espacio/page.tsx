import { CalendarDays, ClipboardCheck, Clock3, Plus, Search, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { countPendingApprovals } from "@/lib/approvals/count";
import { plannedLabel, safeTimezone, zonedDayBounds } from "@/lib/content/time";
import { CONTENT_STATUS_LABEL, type ContentStatus } from "@/lib/content/validation";
import { contactNames, crmPermissions, currentRole, searchContacts } from "@/lib/crm/queries";
import { normalizeSearchTerm, SEARCH_MAX } from "@/lib/crm/search";
import { addDays, dueBucket, todayIn, formatDay } from "@/lib/dates";
import { approvalNotice } from "@/lib/hoy/presentation";
import { createClient } from "@/lib/supabase/server";
import { parseMetrics } from "@/lib/tasks/metrics";
import { opportunityTitles, TASK_COLUMNS, TASK_LIMIT, type TaskRow } from "@/lib/tasks/queries";
import { DoneButton, TaskFlash, TaskMeta, WipWarning } from "./tareas/ui";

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
  const [dated, undated, role, pieces, metrics, pending] = await Promise.all([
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
    countPendingApprovals(supabase),
  ]);
  const tasks: TaskRow[] = dated.data ?? [];
  const plannedPieces: { id: string; title: string; status: ContentStatus; planned_for: string | null }[] =
    pieces.data ?? [];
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
  const notice = approvalNotice(pending);
  const buckets = SECTIONS.map((section) => ({
    ...section,
    items: tasks.filter((task) => dueBucket(task.due_on, today) === section.key),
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
              className="min-h-11 flex-1"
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

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-control border border-notice-border bg-notice px-4 py-1.5 text-notice-foreground">
          <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <ClipboardCheck size={19} className="shrink-0" aria-hidden="true" />
            {notice}
          </p>
          <Link href="/aprobaciones" className="inline-flex min-h-11 items-center font-semibold text-notice-foreground">
            Revisar
          </Link>
        </div>
      )}

      <WipWarning wip={parseMetrics(metrics.data)?.wip} showLink />
      <TaskFlash ok={sp.ok} error={sp.error} />
      {dated.error && <ErrorState />}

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
                    <li key={task.id} className="flex min-h-[60px] items-center justify-between gap-3 py-2">
                      <div className="min-w-0 wrap-anywhere">
                        <strong className="text-sm">{task.title}</strong>
                        <div className="text-xs text-muted-foreground"><TaskMeta task={task} linkLabel={linkLabel(task)} /></div>
                      </div>
                      {canWrite && <div className="shrink-0 [&_button]:min-h-11"><DoneButton id={task.id} back="/espacio" /></div>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <Badge>Sin fecha: {undated.count ?? 0}</Badge>
            <Link href="/espacio/tareas" className="inline-flex min-h-11 items-center font-semibold">Ver todas las tareas →</Link>
          </div>
        </div>

        <Card aria-labelledby="hoy-contenido" className="px-4 py-3 sm:px-5">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h2 id="hoy-contenido">Contenido programado</h2>
            <Link href="/espacio/contenido" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-sm font-semibold">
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
