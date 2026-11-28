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
    <li style={{ marginBottom: "1rem", overflowWrap: "anywhere" }}>
      <strong>{label}</strong>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        {url
          ? <button type="button" disabled={pending} onClick={() => setUrl(undefined)}>Cerrar vista</button>
          : <button type="button" disabled={pending} onClick={view}>Ver archivo</button>}
        <button type="button" disabled={pending} onClick={remove}>Borrar</button>
      </div>
      {message && <p role="status">{message}</p>}
      {url && (
        <div style={{ maxWidth: "36rem" }}>
          {kind === "photo" && mime === "image/heic" && <a href={url} target="_blank" rel="noreferrer">Abrir foto HEIC</a>}
          {kind === "photo" && mime !== "image/heic" && (
            // eslint-disable-next-line @next/next/no-img-element -- URL firmada de una bóveda privada.
            <img src={url} alt={label} style={{ maxWidth: "100%", maxHeight: "24rem" }} />
          )}
          {kind === "video" && <video src={url} aria-label={label} controls style={{ width: "100%" }} />}
          {kind === "voice" && <audio src={url} aria-label={label} controls />}
        </div>
      )}
    </li>
  );
}
