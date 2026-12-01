"use client";

import { useState } from "react";
import { PromptPanel } from "@/components/byoai/prompt-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { mergeLayers, parseDesignDocument } from "@/lib/byoai/formats/design-document";
import { sanitizeDocument, type DesignDocument } from "@/lib/editor/schema";

type Mode = "add" | "replace";
type Preview = { layers: number; discardedImages: number; resized: boolean };

export function DesignPrompt({ getDocument, onApply }: { getDocument: () => DesignDocument; onApply: (next: DesignDocument) => void }) {
  const [mode, setMode] = useState<Mode>("add");
  const [ask, setAsk] = useState<((ok: boolean) => void) | null>(null);

  async function action(pasted: string, step: ByoaiMode): Promise<ByoaiResult<Preview>> {
    const block = extractBlock(pasted, "design_document");
    if (!block.ok) return byoaiError(block.error);
    const parsed = parseDesignDocument(block.value);
    if (!parsed.ok) return byoaiError(parsed.error);
    const current = getDocument();
    const { document, discardedImages } = parsed.value;
    const data = {
      layers: document.layers.length, discardedImages,
      resized: document.width !== current.width || document.height !== current.height,
    };
    if (!document.layers.length) return byoaiError("El diseño pegado no trae capas de texto ni de forma.");
    const merged = mergeLayers(current, document.layers, mode);
    if (!merged.ok) return byoaiError(merged.error);
    try {
      sanitizeDocument(merged.value);
    } catch {
      return byoaiError("El diseño resultante supera 5 MB.");
    }
    if (step === "preview") return { stage: "preview", data };
    if (mode === "replace" && current.layers.length > 0) {
      const confirmed = await new Promise<boolean>((resolve) => setAsk(() => resolve));
      setAsk(null);
      if (!confirmed) return { stage: "preview", data };
    }
    // El diseño pudo cambiar mientras se confirmaba.
    const fresh = mergeLayers(getDocument(), document.layers, mode);
    if (!fresh.ok) return byoaiError(fresh.error);
    onApply(fresh.value);
    return { stage: "done", data, message: `Se ${mode === "add" ? "añadieron" : "colocaron"} ${data.layers} capas.` };
  }

  return (
    <>
      <PromptPanel
        module="editor"
        context="Diseño con lienzo de tamaño fijo; las imágenes se añaden desde la Biblioteca."
        label="Diseñar con tu IA"
        confirmLabel={mode === "add" ? "Añadir capas" : "Sustituir capas"}
        action={action}
        renderPreview={({ layers, discardedImages, resized }) => (
          <div className="space-y-1">
            <p>{layers} capas de texto o forma.</p>
            {discardedImages > 0 && (
              <p role="status">Se descartaron {discardedImages} capas de imagen: las imágenes entran por la Biblioteca, no por la IA.</p>
            )}
            {resized && <p>El tamaño del diseño pegado se ignora; se usa el del lienzo actual.</p>}
          </div>
        )}
      >
        <fieldset className="flex flex-wrap gap-4">
          <legend className="text-sm font-medium">Al aplicar</legend>
          <label className="flex items-center gap-2"><input type="radio" name="design-ai-mode" checked={mode === "add"} onChange={() => setMode("add")} /> Añadir capas</label>
          <label className="flex items-center gap-2"><input type="radio" name="design-ai-mode" checked={mode === "replace"} onChange={() => setMode("replace")} /> Sustituir capas</label>
        </fieldset>
      </PromptPanel>
      <Dialog open={ask !== null} onOpenChange={(open) => { if (!open) ask?.(false); }}>
        <DialogContent title="¿Sustituir las capas?" description="Las capas actuales se reemplazarán por las pegadas.">
          <p className="mt-3 text-sm">Se quitarán todas las capas actuales del diseño. El diseño se guarda solo y esta acción no tiene deshacer.</p>
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose asChild><Button variant="secondary">Cancelar</Button></DialogClose>
            <Button variant="destructive" onClick={() => ask?.(true)}>Sustituir capas</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
