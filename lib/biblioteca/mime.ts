import type { Enums } from "@/lib/supabase/types";

export const MEDIA_BUCKET = "media-library";
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

const kindByMime = {
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "image/gif": "image",
  "video/mp4": "video",
  "video/webm": "video",
  "video/quicktime": "video",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
  "audio/wav": "audio",
  "audio/webm": "audio",
  "audio/ogg": "audio",
} as const satisfies Record<string, Enums<"media_kind">>;

type MediaMime = keyof typeof kindByMime;
export const MEDIA_MIMES = Object.keys(kindByMime) as MediaMime[];

export function mediaKind(mime: string): Enums<"media_kind"> | null {
  return Object.hasOwn(kindByMime, mime) ? kindByMime[mime as MediaMime] : null;
}

export function validateMediaFile({ type, size }: Pick<File, "type" | "size">) {
  const kind = mediaKind(type);
  if (!kind) return { error: "Tipo de archivo no admitido." } as const;
  if (!Number.isInteger(size) || size <= 0 || size > MAX_MEDIA_BYTES) {
    return { error: "El archivo debe pesar entre 1 byte y 50 MiB." } as const;
  }
  return { kind } as const;
}
