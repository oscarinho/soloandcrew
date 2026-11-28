import Link from "next/link";
import { getMediaContext } from "@/lib/biblioteca/context";
import { matchesMediaSearch } from "@/lib/biblioteca/metadata";
import { MEDIA_BUCKET } from "@/lib/biblioteca/mime";
import { moduleLink } from "@/lib/modules/biblioteca";
import type { Enums } from "@/lib/supabase/types";
import { MediaPreview } from "./preview";
import { UploadForm } from "./upload-form";

const kindLabels = { image: "Imagen", video: "Video", audio: "Audio" };
const originLabels = { uploaded: "Subido", generated: "Generado", imported: "Importado" };

type Search = Record<string, string | string[] | undefined>;

function parameter(params: Search, key: string): string {
  return typeof params[key] === "string" ? params[key].trim() : "";
}

export default async function BibliotecaPage({ searchParams }: { searchParams: Promise<Search> }) {
  const [context, params] = await Promise.all([getMediaContext(), searchParams]);
  if (!context) return null;

  const kind = parameter(params, "tipo");
  const origin = parameter(params, "origen");
  const tag = parameter(params, "etiqueta").toLowerCase();
  const search = parameter(params, "q");
  const archived = parameter(params, "archivados") === "1";

  const { supabase, workspaceId, canWrite } = context;
  let query = supabase.from("media_asset").select("id, kind, origin, title, description, tags, storage_path, archived_at")
    .eq("workspace_id", workspaceId);
  if (Object.hasOwn(kindLabels, kind)) query = query.eq("kind", kind as Enums<"media_kind">);
  if (Object.hasOwn(originLabels, origin)) query = query.eq("origin", origin as Enums<"media_origin">);
  if (!archived) query = query.is("archived_at", null);

  const pageSize = 200;
  const assets: NonNullable<Awaited<typeof query>["data"]> = [];
  query.order("created_at", { ascending: false }).order("id");
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw new Error("No se pudo cargar la biblioteca.");
    assets.push(...data);
    if (data.length < pageSize) break;
  }

  const tags = [...new Set(assets.flatMap((asset) => asset.tags).concat(tag || []))]
    .sort((a, b) => a.localeCompare(b, "es"));
  const visibleAssets = assets.filter((asset) =>
    (!tag || asset.tags.includes(tag)) && matchesMediaSearch(asset, search),
  );
  const paths = visibleAssets.map((asset) => asset.storage_path);
  const urls = new Map<string, string>();
  for (let start = 0; start < paths.length; start += pageSize) {
    const { data } = await supabase.storage.from(MEDIA_BUCKET)
      .createSignedUrls(paths.slice(start, start + pageSize), 3600);
    for (const entry of data ?? []) {
      if (entry.path && entry.signedUrl) urls.set(entry.path, entry.signedUrl);
    }
  }

  return (
    <>
      <Link href="/espacio">← Mi espacio</Link>
      <h1>Biblioteca de medios</h1>
      {canWrite && <UploadForm workspaceId={workspaceId} />}

      <form action={moduleLink.href} style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: "0.75rem", marginBottom: "1.5rem" }}>
        <label style={{ display: "grid" }}>Buscar <input name="q" type="search" defaultValue={search} /></label>
        <label style={{ display: "grid" }}>Tipo
          <select name="tipo" defaultValue={kind}>
            <option value="">Todos</option>
            {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label style={{ display: "grid" }}>Origen
          <select name="origen" defaultValue={origin}>
            <option value="">Todos</option>
            {Object.entries(originLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label style={{ display: "grid" }}>Etiqueta
          <select name="etiqueta" defaultValue={tag}>
            <option value="">Todas</option>
            {tags.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
        </label>
        <label><input name="archivados" type="checkbox" value="1" defaultChecked={archived} /> Mostrar archivados</label>
        <button type="submit">Filtrar</button>
      </form>

      {visibleAssets.length === 0 ? <p>No hay medios para estos filtros.</p> : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 16rem), 1fr))", gap: "1rem" }}>
          {visibleAssets.map((asset) => (
            <article key={asset.id} style={{ border: "1px solid #ddd", padding: "1rem", overflowWrap: "anywhere" }}>
              <MediaPreview kind={asset.kind} title={asset.title} url={urls.get(asset.storage_path)} />
              <h2><Link href={`${moduleLink.href}/${asset.id}`}>{asset.title}</Link></h2>
              <p>{kindLabels[asset.kind]} · {originLabels[asset.origin]}{asset.archived_at && " · Archivado"}</p>
              {asset.tags.length > 0 && <p>{asset.tags.join(", ")}</p>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
