"use client";

import { useState, useTransition } from "react";
import type { Enums } from "@/lib/supabase/types";
import { setIdentityConsent } from "./actions";

export function IdentityConsent({ purpose, title, description, granted, date }: {
  purpose: Enums<"identity_purpose">; title: string; description: string; granted: boolean; date?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");

  function toggle() {
    if (!window.confirm(`¿${granted ? "Desactivar" : "Activar"} el consentimiento para «${title}»?`)) return;
    start(async () => {
      setError("");
      try {
        const result = await setIdentityConsent(purpose, !granted);
        if (result.error) setError(result.error);
      } catch {
        setError("No se pudo confirmar la decisión.");
      }
    });
  }

  return (
    <li style={{ marginBottom: "1rem" }}>
      <button type="button" role="switch" aria-checked={granted} aria-label={title} disabled={pending} onClick={toggle}>
        {title} · {granted ? "Activado" : "Apagado"}
      </button>
      <p>{description}</p>
      <p>{date ? `Última decisión · ${date}` : "Sin decisión registrada."}</p>
      {error && <p role="alert">{error}</p>}
    </li>
  );
}
