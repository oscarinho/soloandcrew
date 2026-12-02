import { cleanMarkdown } from "@/lib/byoai/formats/markdown-doc";
import { parseFrontmatter } from "./frontmatter";
import { attachmentType } from "./attachments";
import { notionCallouts, rewriteMarkdownLinks, stripNotionId } from "./notion";
import { inlineLink, linkDestination, markdownLabel, outsideCode, relativeTarget, rewriteWikilinks } from "./obsidian";
import { buildImportTree, type Origin } from "./tree";
import { archivePath, hiddenPath, readZip, ZIP_MAX_BYTES, ZIP_MAX_ENTRIES, ZIP_MAX_ENTRY, ZIP_MAX_TOTAL } from "./zip";

export type Attachment = { bytes: Uint8Array; mime: string };
type Note = ReturnType<typeof parseFrontmatter>;
export type MarkdownSources = {
  notes: Map<string, Note>;
  csvs: Map<string, string>;
  attachments: Map<string, Attachment>;
  warnings: string[];
  emptyFolders: string[];
};

export async function readMarkdownFiles(files: File[]) {
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    if (files[0].size > ZIP_MAX_BYTES) throw new Error("El ZIP admite hasta 50 MiB.");
    return readZip(new Uint8Array(await files[0].arrayBuffer()));
  }
  if (files.some((file) => /\.zip$/i.test(file.name))) throw new Error("Selecciona un solo ZIP.");
  if (files.length > ZIP_MAX_ENTRIES || files.reduce((sum, file) => sum + file.size, 0) > ZIP_MAX_TOTAL ||
    files.some((file) => file.size > ZIP_MAX_ENTRY)) throw new Error("La selección supera el límite de archivos o de tamaño.");
  const entries = new Map<string, Uint8Array>();
  for (const file of files) {
    const path = archivePath(file.webkitRelativePath || file.name);
    if (hiddenPath(path)) continue;
    if (entries.has(path)) throw new Error("La selección contiene rutas duplicadas.");
    entries.set(path, new Uint8Array(await file.arrayBuffer()));
  }
  return entries;
}

export function markdownSources(entries: Map<string, Uint8Array>): MarkdownSources {
  const source: MarkdownSources = { notes: new Map(), csvs: new Map(), attachments: new Map(), warnings: [], emptyFolders: [] };
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  const paths = [...entries.keys()].sort();
  for (const [i, path] of paths.entries()) {
    const bytes = entries.get(path)!;
    if (path.endsWith("/")) {
      if (!paths[i + 1]?.startsWith(path) && Array.from(path).length <= 500) source.emptyFolders.push(path.slice(0, -1));
      continue;
    }
    if ((/\.(md|csv)$/i.test(path)) && Array.from(path).length > 503) {
      source.warnings.push(path.slice(0, 200) + "… · La ruta es demasiado larga.");
      continue;
    }
    if (/\.(md|csv)$/i.test(path)) {
      let text: string;
      try {
        text = utf8.decode(bytes);
      } catch {
        source.warnings.push(path + " · El archivo no está en UTF-8.");
        continue;
      }
      if (/\.md$/i.test(path)) source.notes.set(path, parseFrontmatter(text));
      else source.csvs.set(path, text);
      continue;
    }
    const mime = attachmentType(path, bytes);
    if (mime) source.attachments.set(path, { mime, bytes });
    else source.warnings.push(path + " · Tipo de adjunto no admitido o contenido inválido.");
  }
  return source;
}

export function uniquePaths(items: Iterable<[string, string[]]>) {
  const index = new Map<string, string | null>();
  for (const [path, names] of items) {
    for (const name of names) {
      const key = name.normalize("NFC").toLowerCase();
      if (index.has(key) && index.get(key) !== path) index.set(key, null);
      else index.set(key, path);
    }
  }
  return index;
}

export function planMarkdown(source: MarkdownSources, origin: Origin, tables: string[]) {
  const paths = [...source.notes.keys(), ...tables];
  const roots = buildImportTree(paths.map((path) => ({ path, title: source.notes.get(path)?.title })), origin, source.emptyFolders);
  const names = (path: string) => {
    const leaf = path.split("/").at(-1)!;
    const stem = leaf.replace(/\.(md|csv)$/i, "");
    const note = source.notes.get(path);
    return [leaf, stem, ...(origin === "notion" ? [stripNotionId(stem)] : []),
      ...(note?.title ? [note.title] : []), ...(note?.aliases ?? [])];
  };
  const noteNames = uniquePaths(paths.map((path) => [path, [path, path.replace(/\.md$/i, ""), ...names(path)]]));
  const attachmentNames = uniquePaths(Array.from(source.attachments.keys(), (path) => [path, [path.split("/").at(-1)!]]));
  const known = new Set(paths);

  function render(path: string, documentUrl: (path: string) => string | undefined,
    attachmentUrl: (path: string) => string | undefined) {
    const note = source.notes.get(path);
    if (!note) return { markdown: "", warnings: [], unresolved: [], used: [] };
    const raw = origin === "notion" ? notionCallouts(note.markdown) : note.markdown;
    const unresolved: string[] = [];
    const used = new Set<string>();
    const images: { label: string; url: string; image: boolean }[] = [];
    let placeholder = "/__adjunto_importado__/";
    while (raw.includes(placeholder)) placeholder += "_";

    function image(target: string, label: string, wiki: boolean, embed = true) {
      let located = relativeTarget(path, target);
      if (!located || !source.attachments.has(located)) {
        const wikiName = target.normalize("NFC").toLowerCase();
        located = wiki && source.attachments.has(target) ? target : wiki ? attachmentNames.get(wikiName) ?? undefined : undefined;
      }
      if (/^https?:\/\//i.test(target)) {
        unresolved.push(target);
        return markdownLabel(label);
      }
      const value = located && source.attachments.get(located);
      if (located && value) {
        used.add(located);
        const url = attachmentUrl(located);
        if (url) {
          const index = images.push({ label, url, image: embed && value.mime.startsWith("image/") }) - 1;
          return "[adjunto](" + placeholder + index + ")";
        }
      }
      unresolved.push(target);
      return markdownLabel(label);
    }

    const withImages = outsideCode(raw, (part) => part.replace(inlineLink,
      (match, embed: string, label: string, target: string) => {
        const destination = linkDestination(target);
        if (embed) return image(destination, label, false);
        const local = relativeTarget(path, destination);
        return local && source.attachments.has(local) ? image(destination, label, false, false) : match;
      }));
    const wiki = rewriteWikilinks(withImages, (target) => {
      if (!target) return documentUrl(path);
      const local = relativeTarget(path, target);
      for (const candidate of [local, local && local + ".md", target, target + ".md"]) {
        if (candidate && known.has(candidate)) return documentUrl(candidate);
      }
      const named = noteNames.get(target.normalize("NFC").toLowerCase());
      return named ? documentUrl(named) : undefined;
    }, (target, label) => image(target, label, true));
    unresolved.push(...wiki.unresolved);
    const linked = rewriteMarkdownLinks(wiki.markdown, path, documentUrl, unresolved);
    const cleaned = cleanMarkdown(linked);
    return {
      markdown: outsideCode(cleaned.markdown, (part) => part.replace(inlineLink, (match, embed: string, _label: string, target: string) => {
        if (embed || !target.startsWith(placeholder)) return match;
        const item = images[Number(target.slice(placeholder.length))];
        if (!item) return match;
        return (item.image ? "!" : "") + "[" + markdownLabel(item.label) + "](" + item.url + ")";
      })),
      warnings: [...note.warnings, ...cleaned.warnings],
      unresolved,
      used: [...used],
    };
  }
  return { roots, render };
}
