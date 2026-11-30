import type { GenerationContext } from "./context";
import { generationTitle } from "./input";
import { imageMimeFromBase64, MAX_IMAGE_BYTES } from "./providers/openai-compatible";
import type { ImageMime, ImageSize } from "./providers/types";

const FALLBACK_BUCKET = "gen-output";
const MEDIA_BUCKET = "media-library";
const SIGNED_URL_SECONDS = 3600;

export async function saveGeneratedText(context: GenerationContext, input: {
  model: string; prompt: string; text: string;
}) {
  const title = generationTitle(input.prompt);
  const { data, error } = await context.supabase.from("gen_output").insert({
    workspace_id: context.workspaceId, kind: "text", provider: "openai_compatible",
    model: input.model, title, body: input.text, generation_meta: { prompt: input.prompt, model: input.model },
  }).select("id").single();
  if (error) return null;
  return { id: data.id, title, text: input.text };
}

export async function saveGeneratedImage(context: GenerationContext, input: {
  model: string; prompt: string; size: ImageSize; b64: string; mime: ImageMime;
}) {
  if (imageMimeFromBase64(input.b64) !== input.mime) return null;
  const bytes = Buffer.from(input.b64, "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || bytes.toString("base64") !== input.b64) return null;
  const { workspaceId, supabase } = context;
  const id = crypto.randomUUID();
  const title = generationTitle(input.prompt);
  const path = `${workspaceId}/${id}/imagen.${input.mime === "image/png" ? "png" : "jpg"}`;
  const ids = { p_workspace: workspaceId, p_id: id };

  // El RPC inserta gen_output y su media_asset (origin = 'generated') con la RLS del usuario;
  // la FK diferible gen_output_media_asset_fkey (O7) los une. Sin X1 en el entorno, usa gen-output.
  const { data: bucketId, error: recordError } = await supabase.rpc("gen_record_image", {
    ...ids, p_model: input.model, p_title: title, p_mime: input.mime, p_bytes: bytes.length,
    p_meta: { prompt: input.prompt, model: input.model, size: input.size },
  });
  if (recordError || (bucketId !== MEDIA_BUCKET && bucketId !== FALLBACK_BUCKET)) return null;

  const bucket = supabase.storage.from(bucketId);
  const uploaded = await bucket.upload(path, bytes, { contentType: input.mime, cacheControl: "0" });
  if (uploaded.error) {
    // Comprueba si hubo una subida confirmada antes de revertir sus fichas.
    const object = await bucket.exists(path).catch(() => null);
    if (object?.data === false) await supabase.rpc("gen_discard_image", ids);
    if (!object?.data) return null;
  }

  const { data: signed } = await bucket.createSignedUrl(path, SIGNED_URL_SECONDS);
  return { id, title, url: signed?.signedUrl ?? null };
}

export async function signGeneratedImages(context: GenerationContext, images: {
  storage_path: string | null; media_asset_id: string | null;
}[]) {
  const signed = new Map<string, string>();
  await Promise.all([MEDIA_BUCKET, FALLBACK_BUCKET].map(async (bucket) => {
    const paths = images.flatMap((image) =>
      image.storage_path && (image.media_asset_id ? MEDIA_BUCKET : FALLBACK_BUCKET) === bucket ? [image.storage_path] : [],
    );
    if (!paths.length) return;
    const result = await context.supabase.storage.from(bucket).createSignedUrls(paths, SIGNED_URL_SECONDS);
    for (const item of result.data ?? []) {
      if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
    }
  }));
  return signed;
}
