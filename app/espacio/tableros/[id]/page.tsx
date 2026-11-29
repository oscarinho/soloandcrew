import Link from "next/link";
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
    supabase.from("board_card").select("id, list_id, title, description, due_on, labels").eq("workspace_id", workspaceId)
      .eq("board_id", id).is("archived_at", null).order("position").order("id"),
  ]);
  if (board.error || lists.error || cards.error) throw new Error("No se pudo cargar el tablero.");
  if (!board.data) notFound();

  return (
    <div className="legacy-page">
      <nav className="flex flex-wrap gap-4 text-sm" aria-label="Tableros">
        <Link href="/espacio">← Mi espacio</Link>
        <Link href={moduleLink.href}>Todos los tableros</Link>
      </nav>
      <h1>{board.data.name}</h1>
      {board.data.description && <p>{board.data.description}</p>}
      <div className="canvas-boundary min-w-0 rounded-card border border-border bg-card p-4 shadow-card">
        <Kanban boardId={id} archived={board.data.archived_at !== null} columns={lists.data} cards={cards.data}
          manage={manage} editCards={editCards} today={dateFormat.format(new Date())} />
      </div>
    </div>
  );
}
