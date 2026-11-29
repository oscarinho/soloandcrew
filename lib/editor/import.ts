import { MEDIA_BUCKET } from "@/lib/biblioteca/mime";
import type { ImageBucket } from "./assets";
import type { EditorContext } from "./context";

// Imágenes que el editor puede usar como capa: las visibles de la Biblioteca y las generadas (G1).
// Si en este entorno falta la tabla, available es false y el editor solo ofrece «Subir imagen».
export type ImportItem = { bucket: ImageBucket; path: string; title: string; url: string | null };
export type ImportList = { available: boolean; items: ImportItem[] };

const GEN_BUCKET = "gen-output";
const IMPORT_LIMIT = 60;
const SIGNED_URL_SECONDS = 3600;
// La Biblioteca acepta webp y gif, pero el editor solo usa PNG y JPG (también al exportar).
const IMAGE_MIMES = ["image/png", "image/jpeg"];

export function isMissingTable(code: string | undefined): boolean {
  return code === "42P01" || code === "PGRST205";
}

async function sign(context: EditorContext, bucket: ImageBucket, paths: string[]) {
  const urls = new Map<string, string>();
  if (!paths.length) return urls;
  const { data } = await context.supabase.storage.from(bucket).createSignedUrls(paths, SIGNED_URL_SECONDS);
  for (const item of data ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  return urls;
}

export async function listLibraryImages(context: EditorContext): Promise<ImportList> {
  const { data, error } = await context.supabase.from("media_asset").select("title, storage_path")
    .eq("workspace_id", context.workspaceId).eq("kind", "image").in("mime_type", IMAGE_MIMES)
    .is("archived_at", null).order("created_at", { ascending: false }).limit(IMPORT_LIMIT);
  if (error) return { available: !isMissingTable(error.code), items: [] };
  const urls = await sign(context, MEDIA_BUCKET, data.map((row) => row.storage_path));
  return {
    available: true,
    items: data.map((row) => ({
      bucket: MEDIA_BUCKET, path: row.storage_path, title: row.title, url: urls.get(row.storage_path) ?? null,
    })),
  };
}

export async function listGeneratedImages(context: EditorContext): Promise<ImportList> {
  const { data, error } = await context.supabase.from("gen_output").select("title, storage_path, media_asset_id")
    .eq("workspace_id", context.workspaceId).eq("kind", "image").in("mime_type", IMAGE_MIMES)
    .not("storage_path", "is", null).order("created_at", { ascending: false }).limit(IMPORT_LIMIT);
  if (error) return { available: !isMissingTable(error.code), items: [] };
  // Igual que lib/generacion/library.ts: con ficha en la Biblioteca el archivo vive en media-library.
  const rows = data.flatMap((row) => row.storage_path
    ? [{ title: row.title, path: row.storage_path, bucket: (row.media_asset_id ? MEDIA_BUCKET : GEN_BUCKET) as ImageBucket }]
    : []);
  const [media, gen] = await Promise.all([
    sign(context, MEDIA_BUCKET, rows.filter((row) => row.bucket === MEDIA_BUCKET).map((row) => row.path)),
    sign(context, GEN_BUCKET, rows.filter((row) => row.bucket === GEN_BUCKET).map((row) => row.path)),
  ]);
  return {
    available: true,
    items: rows.map((row) => ({ ...row, url: (row.bucket === MEDIA_BUCKET ? media : gen).get(row.path) ?? null })),
  };
}
