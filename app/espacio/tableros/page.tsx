import Link from "next/link";
import { moduleLink } from "@/lib/modules/tableros";
import { boardContext } from "@/lib/tableros/context";
import { NewBoard } from "./new-board";

export default async function BoardsPage({ searchParams }: { searchParams: Promise<{ archivados?: string }> }) {
  const [context, params] = await Promise.all([boardContext(), searchParams]);
  if (!context) return null;
  const showArchived = params.archivados === "1";
  const query = context.supabase.from("board").select("id, name, description, archived_at")
    .eq("workspace_id", context.workspaceId).order("created_at", { ascending: false });
  const { data, error } = await (showArchived ? query : query.is("archived_at", null));
  if (error) throw new Error("No se pudieron consultar los tableros.");

  return (
    <>
      <Link href="/espacio">← Mi espacio</Link>
      <h1>Tableros</h1>
      {context.manage && <NewBoard />}
      <p>
        <Link href={showArchived ? moduleLink.href : `${moduleLink.href}?archivados=1`}>
          {showArchived ? "Mostrar solo activos" : "Mostrar archivados"}
        </Link>
      </p>
      {data.length === 0 ? <p>No hay tableros disponibles.</p> : (
        <ul>{data.map((board) => (
          <li key={board.id}>
            <Link href={`${moduleLink.href}/${board.id}`}>{board.name}</Link>
            {board.archived_at && " · Archivado"}
            {board.description && <p>{board.description}</p>}
          </li>
        ))}</ul>
      )}
    </>
  );
}
