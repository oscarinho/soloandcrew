import { PenLine } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { moduleLink } from "@/lib/modules/pizarra";
import { whiteboardContext } from "@/lib/pizarra/context";
import { NewWhiteboard, WhiteboardActions } from "./list-actions";

const dateFormat = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil", dateStyle: "medium", timeStyle: "short",
});

export default async function WhiteboardsPage({ searchParams }: { searchParams: Promise<{ archivadas?: string }> }) {
  const [context, params] = await Promise.all([whiteboardContext(), searchParams]);
  if (!context) return null;
  const showArchived = params.archivadas === "1";
  const query = context.supabase.from("whiteboard").select("id, title, archived_at, updated_at")
    .eq("workspace_id", context.workspaceId).order("updated_at", { ascending: false });
  const { data, error } = await (showArchived ? query : query.is("archived_at", null));

  return (
    <div>
      <PageHeader
        title={moduleLink.label}
        description="Dibuja, haz esquemas y pega ideas en un lienzo infinito."
        actions={context.manage ? <NewWhiteboard /> : undefined}
      />
      <p className="mb-4 text-sm">
        <Link href={showArchived ? moduleLink.href : `${moduleLink.href}?archivadas=1`}>
          {showArchived ? "Mostrar solo activas" : "Mostrar archivadas"}
        </Link>
      </p>
      {error ? <ErrorState message="No se pudieron cargar las pizarras." /> : data.length === 0 ? (
        <Card>
          <EmptyState icon={PenLine} title="No hay pizarras"
            description={context.manage ? "Crea una pizarra para empezar a dibujar." : "Aún no tienes pizarras disponibles."} />
        </Card>
      ) : (
        <ul className="grid gap-3">
          {data.map((board) => (
            <li key={board.id}>
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`${moduleLink.href}/${board.id}`} className="font-semibold">{board.title}</Link>
                  <p className="text-sm text-muted-foreground">
                    Última edición: {dateFormat.format(new Date(board.updated_at))}
                    {board.archived_at && " · Archivada"}
                  </p>
                </div>
                {context.manage && <WhiteboardActions id={board.id} title={board.title} archived={board.archived_at !== null} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
