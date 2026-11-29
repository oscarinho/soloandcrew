export function normalizeTags(input: string): string[] {
  return [...new Set(input.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

export function validateMediaMetadata(input: { title: string; description: string; tags: string }) {
  const title = input.title.trim();
  const description = input.description.trim();
  const tags = normalizeTags(input.tags);

  if (!title || Array.from(title).length > 200 || title.includes("\0")) {
    return { error: "El título debe tener entre 1 y 200 caracteres." } as const;
  }
  if (tags.length > 20 || tags.some((tag) => Array.from(tag).length > 40 || tag.includes("\0"))) {
    return { error: "Usa hasta 20 etiquetas de un máximo de 40 caracteres cada una." } as const;
  }
  if (description.includes("\0")) return { error: "La descripción contiene caracteres no admitidos." } as const;
  return { metadata: { title, description: description || null, tags } } as const;
}

export function matchesMediaSearch(
  asset: { title: string; description: string | null; tags: readonly string[] },
  query: string,
): boolean {
  const term = query.trim().toLowerCase();
  // La búsqueda es literal, sin enviar el texto a un filtro SQL o PostgREST.
  return [asset.title, asset.description ?? "", ...asset.tags]
    .some((value) => value.toLowerCase().includes(term));
}
