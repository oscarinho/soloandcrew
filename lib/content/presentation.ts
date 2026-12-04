import type { ContentStatus } from "./validation";

export function contentStatusCounts(
  results: ReadonlyArray<{ status: ContentStatus; count: number | null }>,
): Record<ContentStatus, number | null> {
  const counts: Record<ContentStatus, number | null> = {
    idea: 0, borrador: 0, revision: 0, aprobado: 0, publicado: 0,
  };
  for (const { status, count } of results) counts[status] = count;
  return counts;
}
