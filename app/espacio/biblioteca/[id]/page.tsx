import Link from "next/link";
import { notFound } from "next/navigation";
import { getMediaContext } from "@/lib/biblioteca/context";
import { MEDIA_BUCKET } from "@/lib/biblioteca/mime";
import { isMediaId } from "@/lib/biblioteca/names";
import { moduleLink } from "@/lib/modules/biblioteca";
import { MediaPreview } from "../preview";
import { MediaEditor } from "./media-editor";

export default async function MediaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMediaId(id)) notFound();
  const context = await getMediaContext();
  if (!context) notFound();

  const { data: asset, error } = await context.supabase.from("media_asset")
    .select("id, kind, title, description, tags, generation_meta, file_name, storage_path, archived_at")
    .eq("workspace_id", context.workspaceId).eq("id", id).maybeSingle();
  if (error) throw new Error("No se pudo cargar el medio.");
  if (!asset) notFound();

  const bucket = context.supabase.storage.from(MEDIA_BUCKET);
  const [{ data: preview }, { data: download }] = await Promise.all([
    bucket.createSignedUrl(asset.storage_path, 3600),
    bucket.createSignedUrl(asset.storage_path, 3600, { download: asset.file_name }),
  ]);

  return (
    <div className="legacy-page">
      <nav aria-label="Biblioteca" className="flex flex-wrap gap-4 text-sm">
        <Link href="/espacio">← Mi espacio</Link>
        <Link href={moduleLink.href}>Volver a la biblioteca</Link>
      </nav>
      <h1 className="wrap-anywhere">{asset.title}</h1>
      {asset.archived_at && <p>Archivado</p>}
      <div className="max-w-[50rem]">
        <MediaPreview kind={asset.kind} title={asset.title} description={asset.description} url={preview?.signedUrl} />
      </div>
      {download && <p><a href={download.signedUrl} aria-label={`Descargar archivo «${asset.title}»`}>Descargar archivo</a></p>}

      {context.canWrite ? (
        <MediaEditor
          id={asset.id} title={asset.title} description={asset.description ?? ""}
          tags={asset.tags.join(", ")} archived={asset.archived_at !== null}
        />
      ) : (
        <>
          {asset.description && <p className="whitespace-pre-wrap">{asset.description}</p>}
          {asset.tags.length > 0 && <p>Etiquetas · {asset.tags.join(", ")}</p>}
        </>
      )}
      <h2>Datos de generación</h2>
      <pre className="whitespace-pre-wrap wrap-anywhere">{JSON.stringify(asset.generation_meta, null, 2)}</pre>
    </div>
  );
}
