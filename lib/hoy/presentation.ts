export function approvalNotice(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "1 cosa espera tu aprobación" : String(count) + " cosas esperan tu aprobación";
}
