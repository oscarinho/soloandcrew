"use client";

import "@mantine/core/styles.css";
import "@blocknote/mantine/style.css";
import { es } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { documentSchema, type DocumentBlock } from "@/lib/documentos/schema";
import { documentIcons, documentTitle } from "@/lib/documentos/validation";
import { moduleLink } from "@/lib/modules/documentos";
import type { Json } from "@/lib/supabase/types";
import { archiveDocument, deleteDocument, updateDocumentInfo } from "../actions";
import { NewDocument } from "../new-document";
import { DocPrompt } from "./doc-prompt";

type Doc = { id: string; title: string; content: Json; version: number; icon: string | null; tags: string[]; archived_at: string | null };
type SaveResult = { version: number } | { conflict: true } | { error: string };
type SaveStatus = "saved" | "saving" | "conflict" | "error";

function supportedBlocks(value: Json | undefined): DocumentBlock[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((block) => {
    if (typeof block !== "object" || block === null || Array.isArray(block)) return [];
    if (typeof block.type !== "string" || !Object.hasOwn(documentSchema.blockSpecs, block.type)) return [];
    return [{ ...block, children: supportedBlocks(block.children) } as DocumentBlock];
  });
}

export function DocumentEditor({ document, editable, canDelete }: { document: Doc; editable: boolean; canDelete: boolean }) {
  const initialBlocks = useMemo(() => supportedBlocks(document.content), [document.content]);
  const editor = useCreateBlockNote({
    schema: documentSchema,
    dictionary: es,
    initialContent: initialBlocks.length ? initialBlocks : undefined,
  });
  const [title, setTitle] = useState(document.title);
  const [revision, setRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState(0);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [saveError, setSaveError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const version = useRef(document.version);
  const hasDraft = revision !== savedRevision;
  const archived = document.archived_at !== null;
  const { id } = document;

  useEffect(() => {
    if (!editable || !hasDraft || status !== "saved") return;
    const timeout = window.setTimeout(async () => {
      setStatus("saving");
      try {
        const response = await fetch(`${moduleLink.href}/${id}/guardado`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, version: version.current, content: editor.document }),
        });
        const result = await response.json() as SaveResult;
        if ("conflict" in result) {
          setStatus("conflict");
        } else if ("version" in result && response.ok) {
          version.current = result.version;
          setSavedRevision(revision);
          setStatus("saved");
        } else {
          setStatus("error");
          setSaveError("error" in result ? result.error : "No se pudo guardar el documento.");
        }
      } catch {
        setStatus("error");
        setSaveError("No se pudo confirmar el guardado.");
      }
    }, 1500);
    return () => window.clearTimeout(timeout);
  }, [editable, editor, hasDraft, id, revision, status, title]);

  useEffect(() => {
    if (!hasDraft) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [hasDraft]);

  function run(action: () => Promise<{ error?: string }>, success: string) {
    setMessage("");
    start(async () => {
      const result = await action().catch(() => ({ error: "No se pudo confirmar el cambio." }));
      setMessage(result.error ?? success);
    });
  }

  function saveInfo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(() => updateDocumentInfo(id, form), "Icono y etiquetas guardados.");
  }

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(editor.blocksToMarkdownLossy());
      setMessage("Markdown copiado.");
    } catch {
      setMessage("No se pudo copiar Markdown.");
    }
  }

  function downloadMarkdown() {
    const filename = documentTitle(title).replace(/[<>:"/\\|?*\p{Cc}]/gu, "_");
    const url = URL.createObjectURL(new Blob([editor.blocksToMarkdownLossy()], { type: "text/markdown;charset=utf-8" }));
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${filename}.md`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <article className="my-4 max-w-5xl space-y-3">
      {editable ? (
        <>
          <h1 className="sr-only">{documentTitle(title)}</h1>
          <label className="grid gap-1.5 text-sm font-medium">Título
            <input value={title} placeholder="Sin título" maxLength={200} onChange={(event) => {
              setTitle(event.target.value);
              setRevision((value) => value + 1);
            }} />
          </label>
        </>
      ) : (
        <h1>{document.icon && `${document.icon} `}{documentTitle(title)}</h1>
      )}
      {archived && <p>Documento archivado.</p>}
      {editable && (
        <>
          <form key={`${document.icon}/${JSON.stringify(document.tags)}`} onSubmit={saveInfo}
            className="my-3 flex flex-wrap items-end gap-2">
            <label>Icono{" "}
              <select name="icon" defaultValue={document.icon ?? ""} disabled={pending}>
                <option value="">Sin icono</option>
                {document.icon && !documentIcons.includes(document.icon) && <option value={document.icon}>{document.icon}</option>}
                {documentIcons.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
              </select>
            </label>
            <label>Etiquetas <input name="tags" defaultValue={document.tags.join(", ")} placeholder="Separadas por comas" disabled={pending} /></label>
            <button disabled={pending}>Guardar icono y etiquetas</button>
          </form>
          <p role="status">
            {status === "conflict" ? "Conflicto" : status === "error" ? saveError : hasDraft || status === "saving" ? "Guardando…" : "Guardado"}
            {status === "conflict" && (
              <button type="button" onClick={() => {
                if (window.confirm("¿Recargar el documento y descartar tus cambios pendientes?")) window.location.reload();
              }}>Recargar</button>
            )}
            {status === "error" && <button type="button" onClick={() => setStatus("saved")}>Reintentar</button>}
          </p>
        </>
      )}
      {!editable && document.tags.length > 0 && <p>{document.tags.join(" · ")}</p>}
      <details className="mb-4">
        <summary>Menú del documento</summary>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyMarkdown}>Copiar como Markdown</button>
          <button type="button" onClick={downloadMarkdown}>Descargar .md</button>
          {editable && (
            <button type="button" disabled={pending} onClick={() => run(() => archiveDocument(id, !archived), archived ? "Documento desarchivado." : "Documento archivado.")}>
              {archived ? "Desarchivar" : "Archivar"}
            </button>
          )}
          {canDelete && (
            <button type="button" disabled={pending} onClick={() => {
              if (window.confirm("¿Borrar este documento y todos sus subdocumentos?")) {
                run(() => deleteDocument(id), "Documento borrado.");
              }
            }}>Borrar</button>
          )}
        </div>
        {editable && <NewDocument parentId={id} disabled={hasDraft} />}
      </details>
      {message && <p role="status">{message}</p>}
      {editable && !archived && <DocPrompt editor={editor} />}
      <div className="canvas-boundary isolate min-h-48 rounded-card border border-border bg-card py-2">
        <BlockNoteView editor={editor} editable={editable} theme="light"
          onChange={editable ? () => setRevision((value) => value + 1) : undefined} />
      </div>
    </article>
  );
}
