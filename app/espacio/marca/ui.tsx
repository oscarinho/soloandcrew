"use client";

// Subida de logos desde el navegador con la sesión del usuario (B1b). Las políticas
// de Storage de B1a deciden si puede subir; la ruta siempre va bajo su workspace.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BRAND_BUCKET, LOGO_ACCEPT, logoPath, validateLogoFile } from "@/lib/brand/validation";
import { createClient } from "@/lib/supabase/client";
import { addLogo } from "./actions";

export function LogoUpload({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setMessage(null);
    const v = validateLogoFile(file);
    if (!v.ok) {
      setMessage(v.error);
      input.value = "";
      return;
    }
    setBusy(true);
    try {
      const path = logoPath(workspaceId, crypto.randomUUID(), v.value);
      const { error } = await createClient()
        .storage.from(BRAND_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        setMessage("No se pudo subir el logo. Puede que no tengas permiso.");
        return;
      }
      const saved = await addLogo(path);
      if (!saved.ok) {
        setMessage(saved.error ?? "No se pudo guardar el logo.");
        return;
      }
      setMessage("Logo subido.");
      router.refresh();
    } finally {
      setBusy(false);
      input.value = "";
    }
  }

  return (
    <div>
      <label className="grid gap-1.5 text-sm font-medium">
        Subir logo (PNG, JPG, WebP o SVG; hasta 5 MB)
        <input type="file" accept={LOGO_ACCEPT} onChange={onChange} disabled={busy} />
      </label>
      {busy && <p role="status">Subiendo…</p>}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
