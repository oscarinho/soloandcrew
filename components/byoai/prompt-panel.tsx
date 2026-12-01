"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/input";
import type { ByoaiMode, ByoaiResult } from "@/lib/byoai/action";
import { PASTED_MAX } from "@/lib/byoai/extract";
import { renderPrompt, REQUEST_MAX } from "@/lib/byoai/render";
import { BYOAI_TEMPLATES, type ByoaiFormat, type ByoaiModule } from "@/lib/byoai/templates";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { copyText } from "./clipboard";

type Props<T> = {
  module: ByoaiModule;
  format?: ByoaiFormat;
  context: string;
  label?: string;
  confirmLabel: string;
  action: (pasted: string, mode: ByoaiMode, templateId: string) => Promise<ByoaiResult<T>>;
  renderPreview: (data: T, done: boolean) => ReactNode;
  canConfirm?: (data: T) => boolean;
  onDone?: (data: T) => void;
  children?: ReactNode;
};

export function PromptPanel<T>({
  module, format, context, label = "Crear con tu IA", confirmLabel, action, renderPreview, canConfirm, onDone, children,
}: Props<T>) {
  const templates = BYOAI_TEMPLATES.filter((template) => template.module === module && (!format || template.format === format));
  const [templateId, setTemplateId] = useState<string>(templates[0].id);
  const [request, setRequest] = useState("");
  const [pasted, setPasted] = useState("");
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [result, setResult] = useState<ByoaiResult<T> | null>(null);
  const [pending, startTransition] = useTransition();
  const promptField = useRef<HTMLTextAreaElement>(null);
  const template = templates.find((item) => item.id === templateId) ?? templates[0];
  const pastedTooLong = pasted.length > PASTED_MAX;
  const prompt = renderPrompt(template, { peticion: request, contexto: context });

  function submit(mode: ByoaiMode) {
    startTransition(async () => {
      const next = await action(pasted, mode, templateId);
      setResult(next);
      if (next.stage === "done") {
        setPasted("");
        if (onDone) {
          onDone(next.data);
          setOpen(false);
        }
      }
    });
  }

  return (
    <div className={open ? "w-full" : undefined}>
      <Button type="button" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</Button>
      {open && (
        <Card className="my-3 grid max-w-3xl gap-3 p-4">
          <label className="field-stack">
            Plantilla
            <Select value={templateId} disabled={pending} onChange={(event) => {
              setTemplateId(event.target.value);
              setResult(null);
              setCopyStatus("");
            }}>
              {templates.map((option) => <option value={option.id} key={option.id}>{option.title}</option>)}
            </Select>
          </label>
          <label className="field-stack">
            ¿Qué quieres?
            <Textarea rows={3} maxLength={REQUEST_MAX} value={request} onChange={(event) => {
              setRequest(event.target.value);
              setCopyStatus("");
            }} />
          </label>
          <p className="text-sm text-muted-foreground">Evita escribir datos de contactos en el prompt.</p>
          <label className="field-stack">
            Prompt
            <Textarea rows={8} readOnly ref={promptField} value={prompt} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={async () => {
              if (promptField.current) {
                const copied = await copyText(prompt, promptField.current);
                setCopyStatus(copied ? "Prompt copiado." : "Texto seleccionado. Cópialo manualmente.");
              }
            }}>Copiar prompt</Button>
            <span role="status">{copyStatus}</span>
          </div>
          {children}
          <label className="field-stack">
            Pegar resultado
            <Textarea rows={7} value={pasted} disabled={pending} onChange={(event) => {
              setPasted(event.target.value);
              setResult(null);
            }} />
          </label>
          {pastedTooLong && <p role="alert">El resultado admite hasta 100 000 caracteres.</p>}
          <div>
            <Button type="button" onClick={() => submit("preview")} disabled={pending || pastedTooLong || !pasted.trim()}>
              {pending ? "Procesando…" : "Revisar"}
            </Button>
          </div>
          {result?.stage === "error" && <p role="alert" className="notice-error">{result.error}</p>}
          {result?.stage === "preview" && (
            <>
              <div role="region" aria-label="Vista previa">{renderPreview(result.data, false)}</div>
              {(!canConfirm || canConfirm(result.data)) && (
                <div><Button type="button" onClick={() => submit("confirm")} disabled={pending}>{confirmLabel}</Button></div>
              )}
            </>
          )}
          {result?.stage === "done" && !onDone && (
            <>
              {result.message && <p role="status" className="notice-success">{result.message}</p>}
              {renderPreview(result.data, true)}
            </>
          )}
        </Card>
      )}
    </div>
  );
}
