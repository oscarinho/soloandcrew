import Link from "next/link";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/ui/error-state";
import { moduleLink } from "@/lib/modules/pizarra";
import { whiteboardContext } from "@/lib/pizarra/context";
import { sanitizeScene, type Scene } from "@/lib/pizarra/scene";
import { isWhiteboardId } from "@/lib/pizarra/validation";
import { WhiteboardView } from "./whiteboard-view";
import "./wide.css";

export default async function WhiteboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isWhiteboardId(id)) notFound();
  const context = await whiteboardContext();
  if (!context) notFound();

  const { data, error } = await context.supabase.from("whiteboard")
    .select("id, title, scene, version, archived_at")
    .eq("workspace_id", context.workspaceId).eq("id", id).maybeSingle();
  if (error) return <ErrorState message="No se pudo cargar la pizarra." />;
  if (!data) notFound();

  // Si la escena guardada no se puede leer, no se abre el editor: el autoguardado la sobrescribiría.
  let scene: Scene | null = null;
  try {
    scene = sanitizeScene(data.scene);
  } catch {
    scene = null;
  }
  // Viewer, agente o pizarra archivada: solo lectura. Para contractor la SELECT ya exige la asignación.
  const readOnly = !context.draw || data.archived_at !== null;

  return (
    <div className="whiteboard-wide grid min-w-0 gap-3">
      <nav className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-label="Pizarra">
        <Link href={moduleLink.href}>← Todas las pizarras</Link>
        {data.archived_at && <span className="text-muted-foreground">Archivada · solo lectura</span>}
      </nav>
      {scene ? (
        <WhiteboardView id={data.id} title={data.title} scene={scene} version={data.version} readOnly={readOnly} />
      ) : (
        <>
          <h1 className="sr-only">{data.title}</h1>
          <ErrorState message="No se pudo abrir el contenido de esta pizarra." />
        </>
      )}
    </div>
  );
}
