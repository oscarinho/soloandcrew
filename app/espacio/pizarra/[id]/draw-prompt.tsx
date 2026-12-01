"use client";

import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useState } from "react";
import { PromptPanel } from "@/components/byoai/prompt-panel";
import { Button } from "@/components/ui/button";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { parseSkeleton } from "@/lib/byoai/formats/excalidraw-skeleton";
import { MERMAID_FILES_ERROR, MERMAID_MAX, MERMAID_MAX_EDGES, parseMermaid } from "@/lib/byoai/formats/mermaid";
import { BYOAI_TEMPLATES, type ByoaiFormat } from "@/lib/byoai/templates";
import { sanitizeScene } from "@/lib/pizarra/scene";

type Elements = ReturnType<typeof convertToExcalidrawElements>;
type Skeletons = NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>;
type Prepared = { stage: "error"; error: string } | { stage: "ok"; elements: Elements };
type Tab = "formas" | "mermaid";

async function prepare(text: string, format: ByoaiFormat): Promise<Prepared> {
  if (format === "mermaid") {
    const parsed = parseMermaid(text);
    if (!parsed.ok) return { stage: "error", error: parsed.error };
    try {
      const { parseMermaidToExcalidraw } = await import("@excalidraw/mermaid-to-excalidraw");
      const result = await parseMermaidToExcalidraw(parsed.value, { maxTextSize: MERMAID_MAX, maxEdges: MERMAID_MAX_EDGES });
      if (result.files && Object.keys(result.files).length > 0) return { stage: "error", error: MERMAID_FILES_ERROR };
      return { stage: "ok", elements: convertToExcalidrawElements(result.elements) };
    } catch {
      return { stage: "error", error: "No se pudo interpretar el diagrama. Revisa la sintaxis Mermaid." };
    }
  }
  const parsed = parseSkeleton(text);
  if (!parsed.ok) return { stage: "error", error: parsed.error };
  try {
    return { stage: "ok", elements: convertToExcalidrawElements(parsed.value as unknown as Skeletons) };
  } catch {
    return { stage: "error", error: "No se pudieron convertir las formas." };
  }
}

// Se añade a la derecha de lo que ya hay, sin tapar ni sustituir la escena actual.
function insert(api: ExcalidrawImperativeAPI, added: Elements): string | null {
  const visible = api.getSceneElements();
  let dx = 0;
  let dy = 0;
  if (visible.length && added.length) {
    dx = Math.max(...visible.map((el) => el.x + el.width)) + 60 - Math.min(...added.map((el) => el.x));
    dy = Math.min(...visible.map((el) => el.y)) - Math.min(...added.map((el) => el.y));
  }
  const placed = added.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy })) as Elements;
  const all = [...api.getSceneElementsIncludingDeleted(), ...placed];
  try {
    sanitizeScene({ elements: all, appState: {}, files: api.getFiles() });
  } catch {
    return "La pizarra quedaría demasiado grande (máximo 5 MB).";
  }
  api.updateScene({ elements: all });
  api.scrollToContent(placed, { fitToViewport: true, animate: true });
  return null;
}

export function DrawPrompt({ getApi }: { getApi: () => ExcalidrawImperativeAPI | null }) {
  const [tab, setTab] = useState<Tab>("formas");
  const format: ByoaiFormat = tab === "formas" ? "excalidraw_skeleton" : "mermaid";

  async function action(pasted: string, mode: ByoaiMode): Promise<ByoaiResult<{ count: number }>> {
    const api = getApi();
    if (!api) return byoaiError("El lienzo aún no está listo.");
    const template = BYOAI_TEMPLATES.find((item) => item.module === "pizarra" && item.format === format);
    if (!template) return byoaiError("Solicitud inválida.");
    const block = extractBlock(pasted, template.format);
    if (!block.ok) return byoaiError(block.error);
    const prepared = await prepare(block.value, template.format);
    if (prepared.stage === "error") return byoaiError(prepared.error);
    const data = { count: prepared.elements.length };
    if (mode === "preview") return { stage: "preview", data };
    const problem = insert(api, prepared.elements);
    return problem ? byoaiError(problem) : { stage: "done", data, message: `Se añadieron ${data.count} elementos a la pizarra.` };
  }

  return (
    <PromptPanel
      module="pizarra"
      format={format}
      context="Pizarra en blanco; se añade a la derecha de lo que ya existe."
      label="Dibujar con tu IA"
      confirmLabel="Añadir a la pizarra"
      action={action}
      renderPreview={({ count }) => <p>{count} elementos listos para añadir.</p>}
    >
      <div role="group" aria-label="Tipo de resultado" className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={tab === "formas" ? "primary" : "secondary"} aria-pressed={tab === "formas"} onClick={() => setTab("formas")}>Formas</Button>
        <Button type="button" size="sm" variant={tab === "mermaid" ? "primary" : "secondary"} aria-pressed={tab === "mermaid"} onClick={() => setTab("mermaid")}>Diagrama Mermaid</Button>
      </div>
    </PromptPanel>
  );
}
