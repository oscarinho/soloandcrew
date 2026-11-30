"use client";

import { useState, useTransition } from "react";
import type { Enums } from "@/lib/supabase/types";
import { deleteIdentityItem, viewIdentityItem } from "./actions";

export function IdentityItem({ id, kind, label, mime }: {
  id: string; kind: Enums<"identity_kind">; label: string; mime: string;
}) {
  const [url, setUrl] = useState<string>();
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();

  function view() {
    start(async () => {
      setMessage("");
      try {
        const result = await viewIdentityItem(id);
        setUrl(result.url);
        if (result.error) setMessage(result.error);
      } catch {
        setMessage("No se pudo abrir el archivo.");
      }
    });
  }

  function remove() {
    if (!window.confirm("¿Borrar este archivo de forma permanente?")) return;
    start(async () => {
      setMessage("");
      try {
        const result = await deleteIdentityItem(id);
        if (result.error) setMessage(result.error);
      } catch {
        setMessage("No se pudo confirmar el borrado.");
      }
    });
  }

  return (
    <li className="mb-4 wrap-anywhere">
      <strong>{label}</strong>
      <div className="my-2 flex flex-wrap gap-2">
        {url
          ? <button type="button" aria-expanded={true} aria-label={`Cerrar vista de «${label}»`} disabled={pending} onClick={() => setUrl(undefined)}>Cerrar vista</button>
          : <button type="button" aria-expanded={false} aria-label={`Ver archivo «${label}»`} disabled={pending} onClick={view}>Ver archivo</button>}
        <button type="button" aria-label={`Borrar «${label}»`} disabled={pending} onClick={remove}>Borrar</button>
      </div>
      {message && <p role="alert">{message}</p>}
      {url && (
        <div className="max-w-xl">
          {kind === "photo" && mime === "image/heic" && <a href={url} target="_blank" rel="noreferrer">Abrir foto HEIC</a>}
          {kind === "photo" && mime !== "image/heic" && (
            // eslint-disable-next-line @next/next/no-img-element -- URL firmada de una bóveda privada.
            <img src={url} alt={label} className="max-h-96 max-w-full rounded-control" />
          )}
          {kind === "video" && <video src={url} aria-label={label} controls className="w-full" />}
          {kind === "voice" && <audio src={url} aria-label={label} controls />}
        </div>
      )}
    </li>
  );
}
