import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { moduleLink } from "@/lib/modules/tableros";
import { boardContext } from "@/lib/tableros/context";
import { isBoardId } from "@/lib/tableros/validation";
import { Kanban } from "./kanban";

const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil", year: "numeric", month: "2-digit", day: "2-digit" });

export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isBoardId(id)) notFound();
  const context = await boardContext();
  if (!context) notFound();

  const { supabase, workspaceId, editCards, manage } = context;
  const [board, lists, cards] = await Promise.all([
    supabase.from("board").select("id, name, description, archived_at").eq("workspace_id", workspaceId).eq("id", id).maybeSingle(),
    supabase.from("board_list").select("id, name, position").eq("workspace_id", workspaceId).eq("board_id", id)
      .order("position").order("id"),
    supabase.from("board_card").select("id, list_id, title, description, due_on, labels, task_id").eq("workspace_id", workspaceId)
      .eq("board_id", id).is("archived_at", null).order("position").order("id"),
  ]);
  if (board.error || lists.error || cards.error) throw new Error("No se pudo cargar el tablero.");
  if (!board.data) notFound();

  const taskIds = cards.data.flatMap(({ task_id }) => task_id ? [task_id] : []);
  const [tasks, availableTasks] = await Promise.all([
    taskIds.length ? supabase.from("task").select("id, status, due_on").eq("workspace_id", workspaceId).in("id", taskIds) : null,
    editCards ? supabase.from("task").select("id, title, board_card()").eq("workspace_id", workspaceId)
      .eq("status", "pendiente").is("board_card", null)
      .order("created_at", { ascending: false }).order("id").limit(50) : null,
  ]);
  if (tasks?.error || availableTasks?.error) throw new Error("No se pudieron cargar las tareas del tablero.");
  const tasksById = new Map(tasks?.data?.map((task) => [task.id, task]));

  return (
    <div className="min-w-0">
      <nav className="mb-4 flex flex-wrap gap-4 text-sm text-primary" aria-label="Tableros">
        <Link href="/espacio">← Mi espacio</Link>
        <Link href={moduleLink.href}>Todos los tableros</Link>
      </nav>
      <PageHeader title={board.data.name} description={board.data.description} />
      <div className="canvas-boundary min-w-0 rounded-card border border-border bg-card p-4 shadow-card">
        <Kanban boardId={id} archived={board.data.archived_at !== null} columns={lists.data}
          cards={cards.data.map((card) => ({ ...card, task: card.task_id ? tasksById.get(card.task_id) ?? null : null }))}
          availableTasks={availableTasks?.data ?? []}
          manage={manage} editCards={editCards} today={dateFormat.format(new Date())} />
      </div>
    </div>
  );
}
