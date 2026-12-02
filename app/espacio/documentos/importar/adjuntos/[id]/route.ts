import { MEDIA_BUCKET, validateMediaFile } from "@/lib/biblioteca/mime";
import { isMediaId } from "@/lib/biblioteca/names";
import { getMediaContext } from "@/lib/biblioteca/context";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!isMediaId(id)) return missing();
  const context = await getMediaContext();
  if (!context) return missing();
  const { data } = await context.supabase.from("media_asset").select("storage_path,mime_type,size_bytes,file_name")
    .eq("workspace_id", context.workspaceId).eq("id", id).maybeSingle();
  if (!data || validateMediaFile({ type: data.mime_type, size: data.size_bytes }).error) return missing();

  const { data: blob } = await context.supabase.storage.from(MEDIA_BUCKET).download(data.storage_path);
  if (!blob || blob.size !== data.size_bytes) return missing();
  return new Response(blob, { headers: {
    "Content-Type": data.mime_type,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, no-store",
    "X-File-Name": encodeURIComponent(data.file_name),
  } });
}
