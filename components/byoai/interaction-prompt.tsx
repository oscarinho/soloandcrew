"use client";

import { useRef } from "react";
import type { InteractionDraft } from "@/lib/byoai/formats/interaction";
import { prepareInteraction } from "./interaction-action";
import { PromptPanel } from "./prompt-panel";

export function InteractionPrompt({ context }: { context: string }) {
  const wrapper = useRef<HTMLDivElement>(null);

  function fill({ summary, next_step, next_due_on }: InteractionDraft) {
    const form = wrapper.current?.closest("form");
    if (!form) return;
    const targetSummary = form.elements.namedItem("summary");
    const nextTitle = form.elements.namedItem("next_title");
    const nextDate = form.elements.namedItem("next_due");
    if (targetSummary instanceof HTMLTextAreaElement && nextTitle instanceof HTMLInputElement && nextDate instanceof HTMLInputElement) {
      targetSummary.value = summary;
      nextTitle.value = next_step;
      nextDate.value = next_due_on ?? "";
      targetSummary.focus();
    }
  }

  return (
    <div ref={wrapper}>
      <PromptPanel
        module="conversacion"
        context={context}
        label="Rellenar con tu IA"
        confirmLabel="Rellenar formulario"
        action={prepareInteraction}
        renderPreview={({ summary, next_step, next_due_on }) => (
          <dl className="whitespace-pre-wrap break-words">
            <dt>Resumen</dt><dd>{summary}</dd>
            <dt>Siguiente paso</dt><dd>{next_step || "—"}</dd>
            <dt>Fecha</dt><dd>{next_due_on ?? "—"}</dd>
          </dl>
        )}
        onDone={fill}
      />
    </div>
  );
}
