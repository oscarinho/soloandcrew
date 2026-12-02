"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import type { ExportDoc } from "@/lib/markdown-io/export";

type Props = { document: Pick<ExportDoc, "title" | "tags" | "content"> } | { workspaceId: string };

function download(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = href;
  link.download = name;
  window.document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function readableDocs(workspaceId: string) {
  const client = createClient();
  const docs: ExportDoc[] = [];
  const pageSize = 20;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await client.from("doc").select("id,parent_id,title,tags,content")
      .eq("workspace_id", workspaceId).order("id").range(start, start + pageSize - 1);
    if (error) throw new Error("No se pudieron leer los documentos.");
    docs.push(...data);
    if (data.length < pageSize) return docs;
  }
}

export function MarkdownExport(props: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const single = "document" in props;

  async function save() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const [{ BlockNoteEditor }, { docToMarkdown, exportStem, treeToZip }, { attachmentRoute }] = await Promise.all([
        import("@blocknote/core"), import("@/lib/markdown-io/export"), import("@/lib/markdown-io/attachments"),
      ]);
      const editor = BlockNoteEditor.create();
      if ("document" in props) {
        const { content, title, tags } = props.document;
        const markdown = docToMarkdown(content as Parameters<typeof docToMarkdown>[0], { title, tags }, editor);
        download(new Blob([markdown], { type: "text/markdown;charset=utf-8" }), exportStem(title) + ".md");
      } else {
        const docs = await readableDocs(props.workspaceId);
        if (!docs.length) {
          setMessage("No hay documentos para exportar.");
          return;
        }
        const { bytes, omittedAssets } = await treeToZip(docs, editor, async (id) => {
          try {
            const response = await fetch(attachmentRoute + id);
            const name = response.headers.get("X-File-Name");
            if (!response.ok || !name) return null;
            return { filename: decodeURIComponent(name), bytes: new Uint8Array(await response.arrayBuffer()) };
          } catch {
            return null;
          }
        });
        download(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), "documentos.zip");
        if (omittedAssets) setMessage("Adjuntos no disponibles: " + omittedAssets + ".");
      }
    } catch {
      setMessage("No se pudo preparar la descarga.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button type="button" variant="secondary" disabled={busy} onClick={save}>
        {busy ? "Preparando descarga…" : single ? "Descargar .md" : "Exportar todo (.zip)"}
      </Button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
