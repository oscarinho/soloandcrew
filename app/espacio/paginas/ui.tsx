"use client";

// Editor de páginas (P1): área de texto y vista previa en vivo. El HTML sale de
// lib/markdown, que escapa todo el texto del usuario.
import { PromptPanel } from "@/components/byoai/prompt-panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { useId, useState } from "react";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { parseMarkdownDoc } from "@/lib/byoai/formats/markdown-doc";
import { renderMarkdown } from "@/lib/markdown";
import { BODY_MAX } from "@/lib/pages/validation";

export function MarkdownEditor({ body, ai = false }: { body: string; ai?: boolean }) {
  const id = useId();
  const [text, setText] = useState(body);
  const [preview, setPreview] = useState(false);

  // Solo valida y limpia el Markdown pegado; el texto se guarda con el formulario de siempre.
  async function aiAction(pasted: string, mode: ByoaiMode): Promise<ByoaiResult<{ markdown: string; warnings: string[] }>> {
    const block = extractBlock(pasted, "markdown_doc");
    if (!block.ok) return byoaiError(block.error);
    const parsed = parseMarkdownDoc(block.value);
    if (!parsed.ok) return byoaiError(parsed.error);
    return mode === "preview" ? { stage: "preview", data: parsed.value } : { stage: "done", data: parsed.value };
  }

  return (
    <div className="mb-4 grid gap-2">
      {ai && (
        <PromptPanel
          module="paginas"
          context="Página de texto del espacio, escrita en Markdown."
          label="Crear con tu IA"
          confirmLabel="Usar este texto"
          action={aiAction}
          onDone={({ markdown }) => { setText(markdown); setPreview(false); }}
          renderPreview={({ markdown, warnings }) => (
            <div className="space-y-1">
              <p>{markdown.length} caracteres.{text.trim() && " Reemplazará el texto actual de la página."}</p>
              {warnings.map((warning) => <p key={warning} role="status">{warning}</p>)}
            </div>
          )}
        />
      )}
      <div className="flex flex-wrap items-baseline gap-3 text-sm">
        <label htmlFor={id}>Texto</label>
        <Button variant="secondary" size="sm" type="button" onClick={() => setPreview((p) => !p)}>
          {preview ? "Editar" : "Vista previa"}
        </Button>
        <small id={`${id}-ayuda`} className="text-muted-foreground">Markdown: # título, **negrita**, *cursiva*, - lista, 1. lista, [texto](https://…)</small>
      </div>
      {/* El área de texto sigue en el formulario aunque se vea la vista previa. */}
      <Textarea
        id={id}
        aria-describedby={`${id}-ayuda`}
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
