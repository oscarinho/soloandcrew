import { diffPayload, type Json } from "@/lib/approvals/proposal";

export function proposalTitle(payload: Json): string {
  const fields = diffPayload(payload);
  for (const key of ["title", "titulo", "título", "name", "nombre"]) {
    const field = fields.find(({ field }) => field.toLowerCase() === key);
    if (!field) continue;
    for (const value of [field.after, field.before]) {
      const title = value.trim();
      if (title && title !== "—") return title;
    }
  }
  return "Propuesta";
}
