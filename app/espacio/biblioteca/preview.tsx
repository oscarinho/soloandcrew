import type { Enums } from "@/lib/supabase/types";

export function MediaPreview({ kind, title, description, url }: {
  kind: Enums<"media_kind">;
  title: string;
  description?: string | null;
  url?: string;
}) {
  if (!url) return <p>Vista previa no disponible.</p>;

  if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element -- URL privada firmada de Storage.
    return <img src={url} alt={description?.trim() || title} loading="lazy" className="max-h-[28rem] w-full rounded-control object-contain" />;
  }
  if (kind === "video") {
    return <video src={url} aria-label={title} preload="metadata" controls className="max-h-[28rem] w-full rounded-control" />;
  }
  return <audio src={url} aria-label={title} preload="metadata" controls className="w-full" />;
}
