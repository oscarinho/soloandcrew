const MAX_FILE_NAME = 150;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isIdentityId(value: string): boolean {
  return uuid.test(value);
}

export function sanitizeFileName(input: string): string {
  const leaf = input.split(/[\\/]/).at(-1) ?? "";
  const cleaned = Array.from(leaf.normalize("NFKD"))
    .filter((character) => !/^[\p{Cc}\p{M}]$/u.test(character))
    .join("")
    .replace(/[^a-zA-Z0-9._ -]+/g, "_")
    .trim();

  if (/^\.*$/.test(cleaned)) return "archivo";
  if (cleaned.length <= MAX_FILE_NAME) return cleaned;

  const dot = cleaned.lastIndexOf(".");
  if (dot <= 0 || dot === cleaned.length - 1) {
    const shortened = cleaned.slice(0, MAX_FILE_NAME).trimEnd();
    return /^\.*$/.test(shortened) ? "archivo" : shortened;
  }

  const extension = cleaned.slice(dot, dot + MAX_FILE_NAME - 1).trimEnd();
  return cleaned.slice(0, MAX_FILE_NAME - extension.length) + extension;
}

export function identityStoragePath(workspaceId: string, ownerId: string, itemId: string, fileName: string): string {
  return [workspaceId, ownerId, itemId, sanitizeFileName(fileName)].join("/");
}
