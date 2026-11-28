"use client";

import { useActionState } from "react";
import { documentTemplates } from "@/lib/documentos/templates";
import { createDocument } from "./actions";

export function NewDocument({ parentId, disabled = false }: { parentId: string | null; disabled?: boolean }) {
  const [result, submit, pending] = useActionState(createDocument.bind(null, parentId), {});
  const [templateResult, submitTemplate, creating] = useActionState(createDocument.bind(null, parentId), {});
  const busy = disabled || pending || creating;
  const button = parentId ? "Subdocumento" : "Nuevo documento";
  const templateForm = (
    <form action={submitTemplate} style={{ marginTop: "0.5rem" }}>
      <label>Plantilla{" "}
        <select name="template" required defaultValue="" disabled={busy}>
          <option value="" disabled>Elegir plantilla</option>
          {Object.entries(documentTemplates).map(([key, template]) =>
            <option key={key} value={key}>{template.title}</option>,
          )}
        </select>
      </label>{" "}
      <button disabled={busy}>{parentId ? "Crear subdocumento" : "Crear desde plantilla"}</button>
    </form>
  );

  return (
    <div>
      <form action={submit} style={{ display: "inline" }}>
        <button disabled={busy}>{button}</button>
      </form>
      {parentId ? (
        <details>
          <summary>Crear subdocumento desde plantilla</summary>
          {templateForm}
        </details>
      ) : templateForm}
      {(result.error || templateResult.error) && <p role="alert">{result.error ?? templateResult.error}</p>}
    </div>
  );
}
