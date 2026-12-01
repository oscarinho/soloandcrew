"use client";

import { copyText } from "@/components/byoai/clipboard";
import { PromptPanel } from "@/components/byoai/prompt-panel";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { pieceMarkdown, type MarkdownPiece } from "@/lib/byoai/formats/markdown-piece";
import { useEffect, useRef, useState } from "react";
import { importPieceFromAi } from "./actions";

type Company = { id: string; name: string };

export function ContentPrompt({ context, companies }: { context: string; companies?: Company[] }) {
  const [companyId, setCompanyId] = useState(companies?.[0]?.id ?? "");
  return (
    <PromptPanel
      module="contenido"
      context={context}
      confirmLabel="Crear pieza"
      action={(pasted, mode, template) => importPieceFromAi(pasted, mode, template, companyId)}
      renderPreview={({ title, body }) => (
        <div className="space-y-2">
          <h3>{title}</h3>
          <p className="whitespace-pre-wrap break-words">{body}</p>
        </div>
      )}
    >
      {!!companies?.length && (
        <label className="field-stack">
          Empresa
          <Select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
            {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </Select>
        </label>
      )}
    </PromptPanel>
  );
}

export function PieceMarkdownExport({ title, body }: MarkdownPiece) {
  const markdown = pieceMarkdown({ title, body });
  const field = useRef<HTMLTextAreaElement>(null);
  const [fallback, setFallback] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (fallback) {
      field.current?.focus();
      field.current?.select();
    }
  }, [fallback]);

  function download() {
    const slug = title.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug || "pieza"}.md`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="my-3 flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" onClick={async () => {
        if (!field.current) return;
        const copied = await copyText(markdown, field.current);
        setFallback(!copied);
        setStatus(copied ? "Markdown copiado." : "Texto seleccionado. Cópialo manualmente.");
      }}>Copiar como Markdown</Button>
      <Button type="button" variant="secondary" onClick={download}>Descargar .md</Button>
      <span role="status">{status}</span>
      <Textarea hidden={!fallback} ref={field} aria-label="Markdown de la pieza" value={markdown} readOnly rows={5} />
    </div>
  );
}
