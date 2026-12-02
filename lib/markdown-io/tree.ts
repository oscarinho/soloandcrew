import { stripNotionId } from "./notion";

export type Origin = "obsidian" | "notion";
export type SourceNote = { path: string; title?: string };
export type ImportNode = {
  key: string;
  parentKey: string | null;
  title: string;
  source?: string;
  position: number;
  children: ImportNode[];
};

const cleanExtension = (name: string) => name.replace(/\.(md|csv)$/i, "");

export function buildImportTree(sources: SourceNote[], origin: Origin, emptyFolders: string[] = []): ImportNode[] {
  const roots: ImportNode[] = [];
  const nodes = new Map<string, ImportNode>();
  const titleOf = (part: string) => origin === "notion" ? stripNotionId(part) || part : part;

  function folder(path: string): ImportNode | undefined {
    let parent: ImportNode | undefined;
    let prefix = "";
    for (const name of path ? path.split("/") : []) {
      prefix = prefix ? prefix + "/" + name : name;
      let node = nodes.get(prefix);
      if (!node) {
        node = {
          key: origin + ":" + prefix + "/", parentKey: parent?.key ?? null,
          title: titleOf(name), children: [], position: 0,
        };
        nodes.set(prefix, node);
        (parent?.children ?? roots).push(node);
      }
      parent = node;
    }
    return parent;
  }

  for (const path of emptyFolders) folder(path);
  for (const { path } of sources) folder(path.split("/").slice(0, -1).join("/"));
  for (const { path, title } of sources) {
    const parts = path.split("/");
    const name = parts.pop()!;
    const stem = path.replace(/\.[^/.]+$/, "");
    const matchingFolder = /\.md$/i.test(path) ? nodes.get(stem) : undefined;
    if (matchingFolder && !matchingFolder.source) {
      // La clave de carpeta permanece estable si la nota se incorpora después.
      matchingFolder.source = path;
      if (title) matchingFolder.title = title;
      continue;
    }
    const parent = folder(parts.join("/"));
    (parent?.children ?? roots).push({
      key: origin + ":" + path, parentKey: parent?.key ?? null, title: title || titleOf(cleanExtension(name)),
      source: path, children: [], position: 0,
    });
  }

  const siblingsToOrder = [roots];
  while (siblingsToOrder.length) {
    const siblings = siblingsToOrder.pop()!;
    siblings.sort((a, b) => a.title.localeCompare(b.title, "es") || a.key.localeCompare(b.key));
    siblings.forEach((node, index) => {
      node.position = (index + 1) * 1000;
      if (node.children.length) siblingsToOrder.push(node.children);
    });
  }
  return roots;
}

export function importLevels(roots: ImportNode[]) {
  const levels: ImportNode[][] = [];
  for (let level = roots; level.length; level = level.flatMap((node) => node.children)) levels.push(level);
  return levels;
}
