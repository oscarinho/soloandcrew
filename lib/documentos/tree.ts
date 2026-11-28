export type DocumentNode = { id: string; parent_id: string | null; position: number };
type TreeNode<T> = T & { children: TreeNode<T>[] };

export function documentTrail<T extends DocumentNode>(rows: readonly T[], id: string): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const visited = new Set<string>();
  const trail: T[] = [];
  for (let node = byId.get(id); node && !visited.has(node.id); node = node.parent_id ? byId.get(node.parent_id) : undefined) {
    visited.add(node.id);
    trail.unshift(node);
  }
  return trail;
}

export function buildDocumentTree<T extends DocumentNode>(rows: readonly T[]): TreeNode<T>[] {
  const ordered = [...rows].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const nodes = new Map(ordered.map((row): [string, TreeNode<T>] => [row.id, { ...row, children: [] }]));
  const roots: TreeNode<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
