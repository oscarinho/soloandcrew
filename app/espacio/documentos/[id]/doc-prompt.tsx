"use client";

import { useState } from "react";
import { PromptPanel } from "@/components/byoai/prompt-panel";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { parseMarkdownDoc } from "@/lib/byoai/formats/markdown-doc";
import { validDocumentContent } from "@/lib/documentos/validation";
import type { documentSchema } from "@/lib/documentos/schema";
import type { Json } from "@/lib/supabase/types";

type DocEditor = typeof documentSchema.BlockNoteEditor;
type Placement = "end" | "cursor";
type Preview = { blocks: number; warnings: string[] };

export function DocPrompt({ editor }: { editor: DocEditor }) {
  const [placement, setPlacement] = useState<Placement>("end");

  async function action(pasted: string, mode: ByoaiMode): Promise<ByoaiResult<Preview>> {
    const block = extractBlock(pasted, "markdown_doc");
    if (!block.ok) return byoaiError(block.error);
    const parsed = parseMarkdownDoc(block.value);
    if (!parsed.ok) return byoaiError(parsed.error);
    let blocks;
    try {
      blocks = editor.tryParseMarkdownToBlocks(parsed.value.markdown);
    } catch {
      return byoaiError("No se pudo convertir el Markdown.");
    }
    if (!blocks.length) return byoaiError("El Markdown está vacío.");
    const current = editor.document;
    // Un documento nuevo trae un párrafo vacío: se sustituye en vez de dejarlo suelto.
    const onlyEmpty = current.length === 1 && current[0].type === "paragraph"
      && Array.isArray(current[0].content) && current[0].content.length === 0;
    if (!validDocumentContent((onlyEmpty ? blocks : [...current, ...blocks]) as unknown as Json)) {
      return byoaiError("El documento superaría el límite de 2 MB.");
    }
    const data = { blocks: blocks.length, warnings: parsed.value.warnings };
    if (mode === "preview") return { stage: "preview", data };

    if (onlyEmpty) {
      editor.replaceBlocks(current, blocks);
    } else {
      let reference = current[current.length - 1];
      if (placement === "cursor") {
        try {
          reference = editor.getTextCursorPosition().block;
        } catch {
          // Sin posición del cursor: se inserta al final.
        }
      }
      editor.insertBlocks(blocks, reference, "after");
    }
    return { stage: "done", data, message: `Se insertaron ${data.blocks} bloques.` };
  }

  return (
    <PromptPanel
      module="documentos"
      context="Documento de trabajo escrito en Markdown."
      label="Escribir con tu IA"
      confirmLabel="Insertar en el documento"
      action={action}
      renderPreview={({ blocks, warnings }) => (
        <div className="space-y-1">
          <p>{blocks} bloques listos para insertar.</p>
          {warnings.map((warning) => <p key={warning} role="status">{warning}</p>)}
        </div>
      )}
    >
      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-sm font-medium">Dónde insertar</legend>
        <label className="flex items-center gap-2"><input type="radio" name="doc-ai-placement" checked={placement === "end"} onChange={() => setPlacement("end")} /> Al final</label>
        <label className="flex items-center gap-2"><input type="radio" name="doc-ai-placement" checked={placement === "cursor"} onChange={() => setPlacement("cursor")} /> Después del bloque del cursor</label>
      </fieldset>
    </PromptPanel>
  );
}
