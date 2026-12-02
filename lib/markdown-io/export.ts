import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { deflateSync, strToU8, zipSync, type Zippable } from "fflate";
import { attachmentRoute } from "./attachments";
import { inlineLink, linkDestination, outsideCode, relativeLink } from "./obsidian";
import type { Json } from "@/lib/supabase/types";

type Metadata = { title: string; tags: string[] };
export type ExportDoc = Metadata & { id: string; parent_id: string | null; content: Json };
export type ExportAsset = { filename: string; bytes: Uint8Array };

export function exportStem(title: string) {
  const stem = Array.from(title.normalize("NFC").replace(/[\p{Cc}<>:"/\\|?*#%]/gu, "-").replace(/^[.\s]+|[.\s]+$/g, "")).slice(0, 120)
    .join("").replace(/[.\s]+$/g, "") || "Sin título";
  // Evita que un nombre de carpeta se interprete como metadatos del ZIP o dispositivo en Windows.
  return /^(?:__MACOSX$|(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$))/i.test(stem) ? "_" + stem : stem;
}

export function docToMarkdown(blocks: PartialBlock[], meta: Metadata, editor: Pick<BlockNoteEditor, "blocksToMarkdownLossy">) {
  const markdown = blocks.length ? editor.blocksToMarkdownLossy(blocks) : "";
  return "---\ntitle: " + JSON.stringify(meta.title) + "\ntags: " + JSON.stringify(meta.tags) + "\n---\n\n" + markdown.trimEnd() + "\n";
}

const docUrl = /^\/espacio\/documentos\/([0-9a-f-]{36})(?:#.*)?$/;
const assetUrl = new RegExp("^" + attachmentRoute + "([0-9a-f-]{36})$");

function exportedAssetName(filename: string) {
  const extension = /\.[a-z0-9]{1,8}$/i.exec(filename)?.[0] ?? "";
  return exportStem(extension ? filename.slice(0, -extension.length) : filename) + extension;
}

function exportPaths(docs: ExportDoc[]) {
  const children = new Map<string | null, ExportDoc[]>();
  const ids = new Set(docs.map((doc) => doc.id));
  for (const doc of docs) {
    const parent = doc.parent_id && ids.has(doc.parent_id) ? doc.parent_id : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(doc);
    children.set(parent, siblings);
  }

  const paths = new Map<string, string>();
  function visit(parent: string | null, prefix: string) {
    const used = new Set(parent === null ? ["assets"] : []);
    const siblings = children.get(parent) ?? [];
    for (const doc of siblings) {
      if (paths.has(doc.id)) continue;
      const stem = exportStem(doc.title);
      let part = stem;
      for (let suffix = 2; used.has(part.toLowerCase()) || used.has(part.toLowerCase() + ".md"); suffix++) {
        part = stem + " (" + suffix + ")";
      }
      used.add(part.toLowerCase());
      used.add(part.toLowerCase() + ".md");
      paths.set(doc.id, prefix + part + ".md");
      visit(doc.id, prefix + part + "/");
    }
  }
  visit(null, "");
  return paths;
}

export async function treeToZip(
  docs: ExportDoc[],
  editor: Pick<BlockNoteEditor, "blocksToMarkdownLossy">,
  loadAsset: (id: string) => Promise<ExportAsset | null> = async () => null,
) {
  const paths = exportPaths(docs);
  const archive: Zippable = Object.create(null);
  const assets = new Map<string, string | null>();
  for (const doc of docs) {
    const path = paths.get(doc.id);
    if (!path) continue;
    const markdown = docToMarkdown(doc.content as PartialBlock[], doc, editor);
    const frontmatterEnd = markdown.indexOf("\n---\n", 4) + 5;
    const body = markdown.slice(frontmatterEnd);
    for (const match of body.matchAll(inlineLink)) {
      const id = assetUrl.exec(linkDestination(match[3]))?.[1];
      if (!id || assets.has(id)) continue;
      const asset = await loadAsset(id);
      const assetPath = asset ? "assets/" + id + "-" + exportedAssetName(asset.filename) : null;
      assets.set(id, assetPath);
      if (asset && assetPath) archive[assetPath] = asset.bytes;
    }
    const rewritten = outsideCode(body, (part) => part.replace(inlineLink, (match, bang: string, label: string, raw: string) => {
      const destination = linkDestination(raw);
      const documentId = docUrl.exec(destination)?.[1];
      const assetId = assetUrl.exec(destination)?.[1];
      const target = documentId ? paths.get(documentId) : assetId ? assets.get(assetId) : undefined;
      return target ? bang + "[" + label + "](" + relativeLink(path, target) + ")" : match;
    }));
    const content = strToU8(markdown.slice(0, frontmatterEnd) + rewritten);
    const compressed = deflateSync(content, { level: 3 }).length;
    // Los textos repetitivos deben poder volver a entrar por el límite 100:1.
    archive[path] = compressed < content.length && content.length <= compressed * 100
      ? [content, { level: 3 }] : content;
  }
  return { bytes: zipSync(archive, { level: 0 }), omittedAssets: [...assets.values()].filter((path) => path === null).length };
}
