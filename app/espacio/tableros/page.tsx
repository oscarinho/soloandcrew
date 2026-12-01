import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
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
    <div>
      <Link className="mb-4 inline-block text-sm text-primary" href="/espacio">← Mi espacio</Link>
      <PageHeader title="Tableros" actions={context.manage ? <NewBoard /> : undefined} />
      <p className="mb-4 text-sm text-primary">
        <Link href={showArchived ? moduleLink.href : `${moduleLink.href}?archivados=1`}>
          {showArchived ? "Mostrar solo activos" : "Mostrar archivados"}
        </Link>
      </p>
      {data.length === 0 ? <EmptyState title="No hay tableros disponibles" /> : (
        <ul className="grid gap-3 sm:grid-cols-2">{data.map((board) => (
          <li key={board.id}>
            <Card className="relative h-full space-y-2 hover:border-primary/50 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center gap-2">
                <Link className="font-bold text-primary after:absolute after:inset-0" href={`${moduleLink.href}/${board.id}`}>{board.name}</Link>
                {board.archived_at && <Badge>Archivado</Badge>}
              </div>
              {board.description && <p className="text-sm text-muted-foreground">{board.description}</p>}
            </Card>
          </li>
        ))}</ul>
      )}
    </div>
  );
}
