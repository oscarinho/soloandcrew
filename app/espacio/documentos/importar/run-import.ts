import type { BlockNoteEditor } from "@blocknote/core";
import { createClient } from "@/lib/supabase/client";
import { MEDIA_BUCKET } from "@/lib/biblioteca/mime";
import { mediaStoragePath, sanitizeFileName } from "@/lib/biblioteca/names";
import { registerUpload } from "@/app/espacio/biblioteca/actions";
import { importDocumentBatch } from "../actions";
import { attachmentRoute } from "@/lib/markdown-io/attachments";
import { validImportKey, splitImportBatch, type ImportDraft, type ImportFinish, type ImportResult } from "@/lib/markdown-io/batch";
import { planMarkdown, type Attachment, type MarkdownSources } from "@/lib/markdown-io/import";
import { notionTable } from "@/lib/markdown-io/notion";
import { importLevels, type ImportNode } from "@/lib/markdown-io/tree";
import { validDocumentContent, validDocumentTitle } from "@/lib/documentos/validation";
import type { Json } from "@/lib/supabase/types";

export type Plan = ReturnType<typeof planMarkdown>;
type Prepared = { content: Json; tags: string[]; used: string[]; warnings: string[]; unresolved: string[] } | { error: string };

const documents = "/espacio/documentos";

export function prepareNode(
  editor: BlockNoteEditor, source: MarkdownSources, plan: Plan, node: ImportNode,
  documentUrl: (path: string) => string | undefined, assetUrl: (path: string) => string | undefined,
): Prepared {
  if (!validImportKey(node.key) || !validDocumentTitle(node.title)) return { error: "La ruta o el título son demasiado largos o inválidos." };
  const path = node.source;
  if (!path) return { content: [], tags: [], used: [], warnings: [], unresolved: [] };
  const csv = source.csvs.get(path);
  if (csv !== undefined) {
    const table = notionTable(csv);
    if ("error" in table) return table;
    const content = [table.block] as Json;
    if (!validDocumentContent(content)) return { error: "La tabla supera 2 MiB." };
    return { content, tags: [], used: [], warnings: [], unresolved: [] };
  }
  try {
    const { markdown, used, warnings, unresolved } = plan.render(path, documentUrl, assetUrl);
    const content = (markdown ? editor.tryParseMarkdownToBlocks(markdown) : []) as Json;
    if (!validDocumentContent(content)) return { error: "El contenido supera 2 MiB." };
    return { content, tags: source.notes.get(path)?.tags ?? [], used, warnings, unresolved };
  } catch {
    return { error: "No se pudo convertir el Markdown." };
  }
}

async function mediaId(workspace: string, path: string, bytes: Uint8Array) {
  const header = new TextEncoder().encode(JSON.stringify([workspace, path]));
  const payload = new Uint8Array(header.length + bytes.length);
  payload.set(header);
  payload.set(bytes, header.length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", payload)).subarray(0, 16);
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

async function storeAttachment(workspaceId: string, path: string, attachment: Attachment, bucket: ReturnType<ReturnType<typeof createClient>["storage"]["from"]>) {
  const id = await mediaId(workspaceId, path, attachment.bytes);
  const fileName = sanitizeFileName(path);
  const storage = mediaStoragePath(workspaceId, id, fileName);
  const { error } = await bucket.upload(storage, attachment.bytes, { contentType: attachment.mime, upsert: false });
  if (error && (!("statusCode" in error) || String(error.statusCode) !== "409")) throw error;

  // Nunca borrar aquí un objeto que otra importación concurrente puede estar registrando.
  const payload = { id, workspaceId, fileName, mimeType: attachment.mime, size: attachment.bytes.length };
  const result = await registerUpload(payload).catch(() => registerUpload(payload));
  if (result.error) throw new Error(result.error);
  return attachmentRoute + id;
}

export type Report = { results: ImportResult[]; warnings: string[]; parentId: string | null };

export async function runImport({
  editor, source, plan, workspaceId, selectedParent, update, progress,
}: {
  editor: BlockNoteEditor; source: MarkdownSources; plan: Plan;
  workspaceId: string; selectedParent: string | null; update: boolean; progress: (message: string) => void;
}): Promise<Report> {
  const results = new Map<string, ImportResult>();
  const urls = new Map<string, string>();
  const assetUrls = new Map<string, string>();
  const warnings = [...source.warnings];
  const levels = importLevels(plan.roots);
  const skip = (node: ImportNode, reason: string) => results.set(node.key, { key: node.key, status: "skipped", reason });
  const remember = (row: ImportResult, node: ImportNode) => {
    results.set(row.key, row);
    if (row.id && node.source) urls.set(node.source, documents + "/" + row.id);
  };

  progress("Creando el árbol de documentos…");
  for (const level of levels) {
    const drafts: ImportDraft[] = [];
    const nodes = new Map(level.map((node) => [node.key, node]));
    for (const node of level) {
      const parentId = node.parentKey ? results.get(node.parentKey)?.id : selectedParent;
      if (parentId === undefined) {
        skip(node, "No se pudo importar el documento padre.");
        continue;
      }
      const draft = prepareNode(editor, source, plan, node, () => undefined, () => undefined);
      if ("error" in draft) {
        skip(node, draft.error);
        continue;
      }
      drafts.push({ key: node.key, parentId, title: node.title, tags: draft.tags, position: node.position, content: draft.content });
    }
    for (const rows of splitImportBatch(drafts)) {
      try {
        for (const row of await importDocumentBatch({ phase: "create", update, rows })) remember(row, nodes.get(row.key)!);
      } catch {
        for (const row of rows) skip(nodes.get(row.key)!, "No se pudo confirmar el lote. Vuelve a importar para verificarlo.");
      }
    }
  }

  progress("Subiendo adjuntos y resolviendo enlaces…");
  const bucket = createClient().storage.from(MEDIA_BUCKET);
  const attempted = new Set<string>();
  const finishes: ImportFinish[] = [];
  for (const node of levels.flat()) {
    const row = results.get(node.key);
    if (!row?.id || !row.version || !node.source || row.status === "skipped") continue;
    const isNew = row.status === "created";
    const preliminary = plan.render(node.source, (path) => urls.get(path), (path) => assetUrls.get(path));
    for (const path of preliminary.used) {
      if (attempted.has(path)) continue;
      attempted.add(path);
      try {
        assetUrls.set(path, await storeAttachment(workspaceId, path, source.attachments.get(path)!, bucket));
      } catch {
        warnings.push(path + " · No se pudo subir el adjunto a la Biblioteca.");
      }
    }
    const content = prepareNode(editor, source, plan, node, (path) => urls.get(path), (path) => assetUrls.get(path));
    if ("error" in content) {
      if (isNew) warnings.push(node.key + " · " + content.error);
      else skip(node, content.error);
      continue;
    }
    warnings.push(...content.unresolved.map((target) => node.key + " · Sin resolver: " + target));
    if (isNew && !preliminary.used.length && !/\[\[|\]\(/.test(source.notes.get(node.source)?.markdown ?? "")) continue;
    finishes.push({ key: node.key, id: row.id, version: row.version, title: node.title, tags: content.tags, content: content.content });
  }
  for (const rows of splitImportBatch(finishes)) {
    try {
      for (const row of await importDocumentBatch({ phase: "finish", rows })) {
        if (results.get(row.key)?.status === "created") {
          if (row.reason) warnings.push(row.key + " · " + row.reason);
        } else {
          results.set(row.key, row);
        }
      }
    } catch {
      for (const row of rows) {
        const reason = "No se pudo confirmar la actualización de los enlaces.";
        if (results.get(row.key)?.status === "created") warnings.push(row.key + " · " + reason);
        else results.set(row.key, { key: row.key, status: "skipped", reason });
      }
    }
  }
  for (const node of levels.flat()) {
    if (results.get(node.key)?.status === "pending" && !node.source) {
      const row = results.get(node.key)!;
      results.set(node.key, { ...row, status: "skipped", reason: "La carpeta existente ya está disponible." });
    }
  }

  return { results: [...results.values()], warnings, parentId: selectedParent ?? (plan.roots.length === 1 ? results.get(plan.roots[0].key)?.id ?? null : null) };
}
