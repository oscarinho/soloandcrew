import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/ui/error-state";
import { editorContext } from "@/lib/editor/context";
import { isUuid, sanitizeDocument, type DesignDocument } from "@/lib/editor/schema";
import { moduleLink } from "@/lib/modules/editor";
import { DesignView } from "./design-view";
import "./wide.css";

export default async function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const context = await editorContext();
  if (!context) notFound();

  const { data, error } = await context.supabase.from("design")
    .select("id, title, document, version, archived_at")
    .eq("workspace_id", context.workspaceId).eq("id", id).maybeSingle();
  if (error) return <ErrorState message="No se pudo cargar el diseño." />;
  if (!data) notFound();

  // Si el documento guardado no se puede leer, no se abre el editor: el autoguardado lo sobrescribiría.
  let document: DesignDocument | null = null;
  try {
    document = sanitizeDocument(data.document);
  } catch {
    document = null;
  }
  // Viewer, agente o diseño archivado: solo lectura. Para contractor la SELECT ya exige la asignación.
  const readOnly = !context.edit || data.archived_at !== null;

  return (
    <div className="editor-wide grid min-w-0 gap-3">
      <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-label="Editor">
        <Link href={moduleLink.href}>← Todos los diseños</Link>
        {data.archived_at && <span className="text-muted-foreground">Archivado · solo lectura</span>}
      </nav>
      {(!readOnly || !document) && <h1 className="sr-only">{data.title}</h1>}
      {document ? (
        <DesignView id={data.id} workspaceId={context.workspaceId} title={data.title} document={document}
          version={data.version} readOnly={readOnly} manage={context.manage && !readOnly} />
      ) : (
        <ErrorState message="No se pudo abrir el contenido de este diseño." />
      )}
    </div>
  );
}
