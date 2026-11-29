const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const TITLE_MAX = 160;

export function isWhiteboardId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

// Igual que el check de la base: de 1 a 160 caracteres sin espacios en los extremos.
export function whiteboardTitle(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  return value && Array.from(value).length <= TITLE_MAX && !value.includes("\0") ? value : null;
}

export function isExpectedVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2_147_483_647;
}
