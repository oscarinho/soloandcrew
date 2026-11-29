"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { IDENTITY_BUCKET, identityMimes, validateIdentityFile } from "@/lib/identidad/mime";
import { identityStoragePath, sanitizeFileName } from "@/lib/identidad/names";
import { createClient } from "@/lib/supabase/client";
import type { Enums } from "@/lib/supabase/types";
import { registerIdentityUpload } from "./actions";

export function IdentityUpload({ kind, workspaceId, ownerId }: {
  kind: Enums<"identity_kind">; workspaceId: string; ownerId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (busy || !(file instanceof File)) return;

    const invalid = validateIdentityFile(kind, file.type, file.size);
    if (invalid) {
      setMessage(invalid);
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const bucket = createClient().storage.from(IDENTITY_BUCKET);
      const id = crypto.randomUUID();
      const fileName = sanitizeFileName(file.name);
      const path = identityStoragePath(workspaceId, ownerId, id, fileName);
      const { error } = await bucket.upload(path, file, { cacheControl: "0", contentType: file.type });
      if (error) {
        setMessage("No se pudo subir el archivo.");
        return;
      }
      const input = { id, workspaceId, ownerId, kind, fileName };
      const result = await registerIdentityUpload(input).catch(() => registerIdentityUpload(input));
      if (result.error) {
        if (!result.keepObject) await bucket.remove([path]);
        setMessage(result.error);
        return;
      }
      form.reset();
      setMessage("Archivo guardado.");
      router.refresh();
    } catch {
      setMessage("No se pudo confirmar el resultado de la subida.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload}>
      <label className="mb-2 grid max-w-md gap-1.5 text-sm">Archivo (máximo 50 MiB)
        <input name="file" type="file" accept={identityMimes(kind).join(",")} disabled={busy} required />
      </label>
      <button type="submit" disabled={busy}>{busy ? "Subiendo…" : "Subir archivo"}</button>
      <p role="status">{message}</p>
    </form>
  );
}
