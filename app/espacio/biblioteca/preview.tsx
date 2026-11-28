import type { Enums } from "@/lib/supabase/types";

export function MediaPreview({ kind, title, url }: {
  kind: Enums<"media_kind">;
  title: string;
  url?: string;
}) {
  if (!url) return <p>Vista previa no disponible.</p>;

  if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element -- URL privada firmada de Storage.
    return <img src={url} alt={title} loading="lazy" style={{ width: "100%", maxHeight: "28rem", objectFit: "contain" }} />;
  }
  if (kind === "video") {
    return <video src={url} aria-label={title} preload="metadata" controls style={{ width: "100%", maxHeight: "28rem" }} />;
  }
  return <audio src={url} aria-label={title} preload="metadata" controls style={{ width: "100%" }} />;
}
