import { PageHeader } from "@/components/ui/page-header";
import { ErrorState } from "@/components/ui/error-state";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  calendarRange,
  dayRange,
  formatDay,
  isIsoDate,
  parseCalendarView,
  todayIn,
  type CalendarView,
} from "@/lib/dates";
import { safeTimezone, utcToZoned, zonedDayBounds } from "@/lib/content/time";
import { CONTENT_STATUS_LABEL, type ContentStatus } from "@/lib/content/validation";
import { createClient } from "@/lib/supabase/server";
import { TASK_LIMIT } from "@/lib/tasks/queries";

type Props = { searchParams: Promise<{ vista?: string; desde?: string }> };

type CalTask = { id: string; title: string; status: string; due_on: string };
type CalPiece = { id: string; title: string; status: ContentStatus; time: string };

const VIEWS: { key: CalendarView; label: string }[] = [
  { key: "semana", label: "Semana" },
  { key: "mes", label: "Mes" },
  { key: "lista", label: "Lista" },
];

const WEEKDAYS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

export default function CalendarioPage(props: Props) {
  return (
    <section>
      <PageHeader title="Calendario" />
      <Suspense fallback={<p role="status">Cargando…</p>}>
        <Calendario {...props} />
      </Suspense>
    </section>
  );
}

function href(view: CalendarView, desde: string): string {
  return `/espacio/calendario?vista=${view}&desde=${desde}`;
}

function monthLabel(date: string): string {
  return new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

function TaskItem({ task }: { task: CalTask }) {
  const done = task.status === "hecho";
  return (
    <li className="my-1 wrap-anywhere text-sm">
      <Link
        href={`/espacio/tareas?editar=${task.id}`}
        className={done ? "text-muted-foreground line-through" : undefined}
      >
        {task.title}
      </Link>
    </li>
  );
}

function TaskList({ tasks, pieces = [] }: { tasks: CalTask[]; pieces?: CalPiece[] }) {
  if (!tasks.length && !pieces.length) return null;
  return (
    <ul className="space-y-1">
      {tasks.map((t) => (
        <TaskItem key={t.id} task={t} />
      ))}
      {pieces.map((p) => (
        <li key={p.id} className="my-1 wrap-anywhere text-sm">
          <Link
            href={`/espacio/contenido?editar=${p.id}`}
            title={`Contenido · ${CONTENT_STATUS_LABEL[p.status]}`}
            className={p.status === "publicado" ? "text-muted-foreground" : undefined}
          >
            ✎ {p.time} {p.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Calendario({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/calendario");
  const [{ data: ws }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id").order("created_at").limit(1),
    supabase.from("profile").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  const workspaceId = ws?.[0]?.id;
  if (!workspaceId) redirect("/espacio");

  const today = todayIn(profile?.timezone);
  const view = parseCalendarView(sp.vista);
  const anchor = isIsoDate(sp.desde) ? sp.desde : today;
  const range = calendarRange(view, anchor);

  const bounds = zonedDayBounds(range.from, range.to, safeTimezone(profile?.timezone));
  const [{ data, error }, pieces] = await Promise.all([
    supabase
      .from("task")
      .select("id, title, status, due_on")
      .eq("workspace_id", workspaceId)
      .gte("due_on", range.from)
      .lte("due_on", range.to)
      .order("due_on")
      .order("created_at")
      .limit(TASK_LIMIT),
    // E1: piezas de contenido planificadas en el periodo (día local del perfil).
    supabase
      .from("content_piece")
      .select("id, title, status, planned_for")
      .eq("workspace_id", workspaceId)
      .gte("planned_for", bounds.start)
      .lt("planned_for", bounds.end)
      .order("planned_for")
      .limit(TASK_LIMIT),
  ]);
  const byDay = new Map<string, CalTask[]>();
  for (const t of data ?? []) {
    if (!t.due_on) continue;
    const list = byDay.get(t.due_on) ?? [];
    list.push({ ...t, due_on: t.due_on });
    byDay.set(t.due_on, list);
  }
  const piecesByDay = new Map<string, CalPiece[]>();
  for (const p of pieces.data ?? []) {
    if (!p.planned_for) continue;
    const { date, time } = utcToZoned(p.planned_for, profile?.timezone);
    const list = piecesByDay.get(date) ?? [];
    list.push({ id: p.id, title: p.title, status: p.status, time });
    piecesByDay.set(date, list);
  }
  const days = dayRange(range.from, range.to);
  const title =
    view === "semana" ? `${formatDay(range.from)} – ${formatDay(range.to)}` : monthLabel(range.monthStart);
  const dayClassName = (d: string) => [
    "min-w-0 rounded-control border border-border bg-card p-2",
    view === "mes" ? "min-h-20" : "min-h-28",
    d === today ? "border-primary/45 bg-primary/5" : "",
    view === "mes" && (d < range.monthStart || d > range.monthEnd) ? "text-muted-foreground" : "",
  ].join(" ");

  return (
    <>
      <nav aria-label="Vista" className="filter-strip mb-3 w-fit">
        {VIEWS.map((v) =>
          v.key === view ? (
            <strong key={v.key} aria-current="page">{v.label}</strong>
          ) : (
            <Link key={v.key} href={href(v.key, anchor)}>
              {v.label}
            </Link>
          ),
        )}
      </nav>
      <nav aria-label="Periodo" className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <Link href={href(view, range.prev)}>← Anterior</Link>
        <Link href={href(view, today)}>Hoy</Link>
        <Link href={href(view, range.next)}>Siguiente →</Link>
        <span className="font-semibold">{title}</span>
        {/* Descarga directa: un <a> normal, no navegación del cliente. */}
        <a href={`/espacio/calendario/ics?desde=${range.from}&hasta=${range.to}`} download aria-label={`Descargar .ics · ${title}`}>
          Descargar .ics
        </a>
      </nav>

      {error && <ErrorState />}
      {pieces.error && <ErrorState message="No se pudieron cargar las piezas de contenido." />}
      {(data?.length ?? 0) >= TASK_LIMIT && <p role="status">Se muestran las primeras {TASK_LIMIT} tareas del periodo.</p>}
      {(pieces.data?.length ?? 0) >= TASK_LIMIT && <p role="status">Se muestran las primeras {TASK_LIMIT} piezas del periodo.</p>}

      {view === "lista" ? (
        byDay.size === 0 && piecesByDay.size === 0 ? (
          <p role="status">No hay tareas ni contenido con fecha en este periodo.</p>
        ) : (
          days
            .filter((d) => byDay.has(d) || piecesByDay.has(d))
            .map((d) => (
              <div key={d} className="px-4 py-3">
                <h2 className="mb-1 text-base">
                  {formatDay(d)}
                  {d === today && " · hoy"}
                </h2>
                <TaskList tasks={byDay.get(d) ?? []} pieces={piecesByDay.get(d)} />
              </div>
            ))
        )
      ) : (
        <div className="grid grid-cols-[repeat(7,minmax(6rem,1fr))] gap-1 overflow-x-auto pb-2 md:grid-cols-7">
          {view === "mes" &&
            WEEKDAYS.map((w) => (
              <div key={w} className="py-2 text-center text-xs font-semibold text-muted-foreground">
                {w}
              </div>
            ))}
          {days.map((d) => (
            <div key={d} className={dayClassName(d)}>
              <time dateTime={d} aria-current={d === today ? "date" : undefined} className={d === today ? "block text-sm font-bold" : "block text-sm"}>
                {view === "mes" ? (
                  <>
                    <span aria-hidden="true">{Number(d.slice(8))}</span>
                    <span className="sr-only">{formatDay(d)}</span>
                  </>
                ) : formatDay(d)}
              </time>
              <TaskList tasks={byDay.get(d) ?? []} pieces={piecesByDay.get(d)} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
