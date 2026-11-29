"use client";

// Editor de páginas (P1): área de texto y vista previa en vivo. El HTML sale de
// lib/markdown, que escapa todo el texto del usuario.
import { useState } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { BODY_MAX } from "@/lib/pages/validation";

const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem" } as const;

export function MarkdownEditor({ body }: { body: string }) {
  const [text, setText] = useState(body);
  const [preview, setPreview] = useState(false);
  return (
    <div style={field}>
      <div style={{ display: "flex", gap: "0.75rem", alignItems: "baseline", flexWrap: "wrap" }}>
        <label htmlFor="body_md">Texto</label>
        <button type="button" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>
          {preview ? "Editar" : "Vista previa"}
        </button>
        <small>Markdown: # título, **negrita**, *cursiva*, - lista, 1. lista, [texto](https://…)</small>
      </div>
      {/* El área de texto sigue en el formulario aunque se vea la vista previa. */}
      <textarea
        id="body_md"
        name="body_md"
        rows={18}
        maxLength={BODY_MAX}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        hidden={preview}
        style={{ fontFamily: "monospace" }}
      />
      {preview && <MarkdownView source={text} />}
    </div>
  );
}

export function MarkdownView({ source }: { source: string }) {
  if (!source.trim()) return <p>Sin texto.</p>;
  return (
    <div
      style={{ border: "1px solid #eee", borderRadius: 6, padding: "0.5rem 1rem", overflowWrap: "anywhere" }}
      // Seguro: renderMarkdown escapa todo el HTML y solo emite etiquetas fijas.
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }}
    />
  );
}
