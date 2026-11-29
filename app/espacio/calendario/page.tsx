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
      <h1>Calendario</h1>
      <Suspense fallback={<p>Cargando…</p>}>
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
    <li style={{ margin: "0.15rem 0" }}>
      <Link
        href={`/espacio/tareas?editar=${task.id}`}
        style={done ? { textDecoration: "line-through", color: "#777" } : undefined}
      >
        {task.title}
      </Link>
    </li>
  );
}

function TaskList({ tasks, pieces = [] }: { tasks: CalTask[]; pieces?: CalPiece[] }) {
  if (!tasks.length && !pieces.length) return null;
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {tasks.map((t) => (
        <TaskItem key={t.id} task={t} />
      ))}
      {pieces.map((p) => (
        <li key={p.id} style={{ margin: "0.15rem 0" }}>
          <Link
            href={`/espacio/contenido?editar=${p.id}`}
            title={`Contenido · ${CONTENT_STATUS_LABEL[p.status]}`}
            style={p.status === "publicado" ? { color: "#777" } : undefined}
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
  const dayStyle = (d: string) => ({
    border: "1px solid #ddd",
    borderRadius: 6,
    padding: "0.4rem",
    minHeight: view === "mes" ? 80 : 120,
    background: d === today ? "#fff8dc" : undefined,
    color: view === "mes" && (d < range.monthStart || d > range.monthEnd) ? "#999" : undefined,
  });

  return (
    <>
      <nav aria-label="Vista" style={{ display: "flex", gap: "0.75rem", marginBottom: "0.5rem" }}>
        {VIEWS.map((v) =>
          v.key === view ? (
            <strong key={v.key}>{v.label}</strong>
          ) : (
            <Link key={v.key} href={href(v.key, anchor)}>
              {v.label}
            </Link>
          ),
        )}
      </nav>
      <nav aria-label="Periodo" style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
        <Link href={href(view, range.prev)}>← Anterior</Link>
        <Link href={href(view, today)}>Hoy</Link>
        <Link href={href(view, range.next)}>Siguiente →</Link>
        <span style={{ fontWeight: 600 }}>{title}</span>
        {/* Descarga directa: un <a> normal, no navegación del cliente. */}
        <a href={`/espacio/calendario/ics?desde=${range.from}&hasta=${range.to}`} download>
          Descargar .ics
        </a>
      </nav>

      {error && <p role="alert">No se pudieron cargar las tareas.</p>}
      {pieces.error && <p role="alert">No se pudieron cargar las piezas de contenido.</p>}
      {(data?.length ?? 0) >= TASK_LIMIT && <p>Se muestran las primeras {TASK_LIMIT} tareas del periodo.</p>}
      {(pieces.data?.length ?? 0) >= TASK_LIMIT && <p>Se muestran las primeras {TASK_LIMIT} piezas del periodo.</p>}

      {view === "lista" ? (
        byDay.size === 0 && piecesByDay.size === 0 ? (
          <p>No hay tareas ni contenido con fecha en este periodo.</p>
        ) : (
          days
            .filter((d) => byDay.has(d) || piecesByDay.has(d))
            .map((d) => (
              <div key={d} style={{ borderTop: "1px solid #eee", padding: "0.5rem 0" }}>
                <h2 style={{ fontSize: "1rem", margin: "0 0 0.25rem" }}>
                  {formatDay(d)}
                  {d === today && " · hoy"}
                </h2>
                <TaskList tasks={byDay.get(d) ?? []} pieces={piecesByDay.get(d)} />
              </div>
            ))
        )
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: "0.25rem" }}>
          {view === "mes" &&
            WEEKDAYS.map((w) => (
              <div key={w} style={{ fontWeight: 600, textAlign: "center" }}>
                {w}
              </div>
            ))}
          {days.map((d) => (
            <div key={d} style={dayStyle(d)}>
              <div style={{ fontSize: "0.85rem", fontWeight: d === today ? 700 : 400 }}>
                {view === "mes" ? Number(d.slice(8)) : formatDay(d)}
              </div>
              <TaskList tasks={byDay.get(d) ?? []} pieces={piecesByDay.get(d)} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
