const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isBoardId(value: unknown): value is string {
  return typeof value === "string" && id.test(value);
}

export function boardText(input: FormDataEntryValue | null, limit: number): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  return value && Array.from(value).length <= limit && !value.includes("\0") ? value : null;
}

export function boardLabels(input: string): string[] | null {
  const labels = [...new Set(input.split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean))];
  return labels.length <= 10 && labels.every((label) => Array.from(label).length <= 30 && !label.includes("\0"))
    ? labels : null;
}

export function isBoardDate(input: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input) || input.startsWith("0000")) return false;
  const time = Date.parse(input);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === input;
}

export function boardCardFields(form: FormData) {
  const title = boardText(form.get("title"), 200);
  const description = String(form.get("description") ?? "").trim();
  const due = String(form.get("due") ?? "");
  const labels = boardLabels(String(form.get("labels") ?? ""));
  if (!title || !labels || (due && !isBoardDate(due)) || description.includes("\0")) return null;
  return { title, description: description || null, due_on: due || null, labels };
}
