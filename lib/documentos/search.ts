export function normalizeDocumentSearch(query: string): string {
  return Array.from(query.normalize("NFC")
    .replace(/[“”«»]/gu, '"')
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()).slice(0, 250).join("").trimEnd();
}
