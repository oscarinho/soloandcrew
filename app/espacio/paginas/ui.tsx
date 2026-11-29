"use client";

// Editor de páginas (P1): área de texto y vista previa en vivo. El HTML sale de
// lib/markdown, que escapa todo el texto del usuario.
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { useState } from "react";
import { renderMarkdown } from "@/lib/markdown";
import { BODY_MAX } from "@/lib/pages/validation";

export function MarkdownEditor({ body }: { body: string }) {
  const [text, setText] = useState(body);
  const [preview, setPreview] = useState(false);
  return (
    <div className="mb-4 grid gap-2">
      <div className="flex flex-wrap items-baseline gap-3 text-sm">
        <label htmlFor="body_md">Texto</label>
        <Button variant="secondary" size="sm" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>
          {preview ? "Editar" : "Vista previa"}
        </Button>
        <small className="text-muted-foreground">Markdown: # título, **negrita**, *cursiva*, - lista, 1. lista, [texto](https://…)</small>
      </div>
      {/* El área de texto sigue en el formulario aunque se vea la vista previa. */}
      <Textarea
        id="body_md"
        name="body_md"
        rows={18}
        maxLength={BODY_MAX}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        hidden={preview}
        className="font-mono"
      />
      {preview && <MarkdownView source={text} />}
    </div>
  );
}

export function MarkdownView({ source }: { source: string }) {
  if (!source.trim()) return <p>Sin texto.</p>;
  return (
    <div
      className="wrap-anywhere rounded-control border border-border bg-card px-4 py-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
      // Seguro: renderMarkdown escapa todo el HTML y solo emite etiquetas fijas.
      dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }}
    />
  );
}
