import { Shapes } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import { editorContext } from "@/lib/editor/context";
import { moduleLink } from "@/lib/modules/editor";
import { DesignActions, NewDesign } from "./list-actions";

const dateFormat = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil", dateStyle: "medium", timeStyle: "short",
});

export default async function DesignsPage({ searchParams }: { searchParams: Promise<{ archivados?: string }> }) {
  const [context, params] = await Promise.all([editorContext(), searchParams]);
  if (!context) return null;
  const showArchived = params.archivados === "1";
  const query = context.supabase.from("design").select("id, title, width, height, archived_at, updated_at")
    .eq("workspace_id", context.workspaceId).order("updated_at", { ascending: false });
  const { data, error } = await (showArchived ? query : query.is("archived_at", null));

  return (
    <div>
      <PageHeader
        title={moduleLink.label}
        description="Crea posts, stories y diapositivas, y retoca lo que genera la IA."
        actions={context.manage ? <NewDesign /> : undefined}
      />
      <p className="mb-4 text-sm">
        <Link href={showArchived ? moduleLink.href : `${moduleLink.href}?archivados=1`}>
          {showArchived ? "Mostrar solo activos" : "Mostrar archivados"}
        </Link>
      </p>
      {error ? <ErrorState message="No se pudieron cargar los diseños." /> : data.length === 0 ? (
        <Card>
          <EmptyState icon={Shapes} title="No hay diseños"
            description={context.manage ? "Crea un diseño para empezar." : "Aún no tienes diseños disponibles."} />
        </Card>
      ) : (
        <ul className="grid gap-3">
          {data.map((design) => (
            <li key={design.id}>
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`${moduleLink.href}/${design.id}`} className="font-semibold">{design.title}</Link>
                  <p className="text-sm text-muted-foreground">
                    {design.width}×{design.height} px · Última edición: {dateFormat.format(new Date(design.updated_at))}
                    {design.archived_at && " · Archivado"}
                  </p>
                </div>
                {context.manage && <DesignActions id={design.id} title={design.title} archived={design.archived_at !== null} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
