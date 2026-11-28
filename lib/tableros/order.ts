export const POSITION_STEP = 1000;
const MIN_GAP = 1e-6;
const MAX_POSITION = 1e12;

/** null indica que hay que renumerar la lista. */
export function positionBetween(previous: number | null, next: number | null): number | null {
  if (previous !== null && next !== null && next - previous < MIN_GAP) return null;
  const position = previous === null
    ? next === null ? POSITION_STEP : next - POSITION_STEP
    : next === null ? previous + POSITION_STEP : previous + (next - previous) / 2;
  if (!Number.isFinite(position) || Math.abs(position) > MAX_POSITION ||
      (previous !== null && position <= previous) || (next !== null && position >= next)) return null;
  return position;
}

export function renumber<T extends { position: number }>(ordered: readonly T[]): T[] {
  return ordered.map((entry, index) => ({ ...entry, position: (index + 1) * POSITION_STEP }));
}
