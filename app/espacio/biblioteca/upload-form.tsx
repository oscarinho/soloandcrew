"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { MEDIA_BUCKET, MEDIA_MIMES, validateMediaFile } from "@/lib/biblioteca/mime";
import { mediaStoragePath, sanitizeFileName } from "@/lib/biblioteca/names";
import { createClient } from "@/lib/supabase/client";
import { registerUpload } from "./actions";

export function UploadForm({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const files = Array.from(input.current?.files ?? []);
    if (uploading || !files.length) return;

    setUploading(true);
    setMessages([]);
    const bucket = createClient().storage.from(MEDIA_BUCKET);
    let registered = 0;

    try {
      for (const file of files) {
        const validation = validateMediaFile(file);
        if (validation.error) {
          setMessages((current) => [...current, `${file.name}: ${validation.error}`]);
          continue;
        }

        try {
          const id = crypto.randomUUID();
          const fileName = sanitizeFileName(file.name);
          const path = mediaStoragePath(workspaceId, id, fileName);
          const { error } = await bucket.upload(path, file, { contentType: file.type });
          if (error) {
            setMessages((current) => [...current, `${file.name}: no se pudo subir.`]);
            continue;
          }

          const payload = { id, workspaceId, fileName, mimeType: file.type, size: file.size };
          const result = await registerUpload(payload).catch(() => registerUpload(payload));
          if (!result.error) {
            registered += 1;
            continue;
          }

          const cleanup = result.keepObject ? undefined : await bucket.remove([path]);
          const cleaned = cleanup?.data?.some((object) => object.name === path);
          const message = cleaned ? result.error : `${result.error} No se pudo confirmar la limpieza.`;
          setMessages((current) => [...current, `${file.name}: ${message}`]);
        } catch {
          setMessages((current) => [...current, `${file.name}: no se pudo confirmar el resultado de la subida.`]);
        }
      }
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
      if (registered) {
        setMessages((current) => [...current, registered === 1 ? "1 archivo subido." : `${registered} archivos subidos.`]);
      }
      router.refresh();
    }
  }

  return (
    <form onSubmit={upload} style={{ margin: "1.5rem 0" }}>
      <label htmlFor="media-files">Imágenes, videos o audios (hasta 50 MiB por archivo)</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.5rem" }}>
        <input id="media-files" ref={input} type="file" accept={MEDIA_MIMES.join(",")} multiple disabled={uploading} required />
        <button type="submit" disabled={uploading}>{uploading ? "Subiendo…" : "Subir archivos"}</button>
      </div>
      <div role="status">
        {messages.length > 0 && <ul>{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>}
      </div>
    </form>
  );
}
