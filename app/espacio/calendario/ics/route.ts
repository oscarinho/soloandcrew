// K1 — Descarga .ics de las tareas con fecha: GET /espacio/calendario/ics?desde=YYYY-MM-DD&hasta=YYYY-MM-DD.
// Usa la sesión del usuario (cookies): la RLS decide qué tareas entran. Rango
// máximo de 366 días, ambos extremos incluidos.
import { buildIcs, taskUid } from "@/lib/calendar/ics";
import { parseDateRange } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

// Tope de eventos por archivo; 366 días de tareas caben de sobra en el uso esperado.
const ICS_TASK_LIMIT = 2000;

function plain(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const range = parseDateRange(params.get("desde"), params.get("hasta"));
  if (!range.ok) return plain(400, range.error);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return plain(401, "Inicia sesión para descargar el calendario.");

  const { data: ws } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = ws?.[0]?.id;
  if (!workspaceId) return plain(404, "No tienes un espacio.");

  const { data, error } = await supabase
    .from("task")
    .select("id, title, status, due_on")
    .eq("workspace_id", workspaceId)
    .gte("due_on", range.from)
    .lte("due_on", range.to)
    .order("due_on")
    .order("created_at")
    .limit(ICS_TASK_LIMIT);
  if (error) return plain(500, "No se pudieron cargar las tareas.");

  const body = buildIcs(
    (data ?? [])
      .filter((t): t is typeof t & { due_on: string } => Boolean(t.due_on))
      .map((t) => ({
        uid: taskUid(t.id),
        date: t.due_on,
        summary: t.status === "hecho" ? `(hecha) ${t.title}` : t.title,
      })),
  );

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="soloandcrew-${range.from}_${range.to}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
