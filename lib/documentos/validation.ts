import type { Json } from "@/lib/supabase/types";

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const documentIcons = ["📄", "📝", "📘", "📌", "💡", "📋", "🎯", "🗂️", "📊"];

export function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && id.test(value);
}

export function validDocumentTitle(title: string): boolean {
  return Array.from(title).length <= 200 && !title.includes("\0");
}

export function validDocumentContent(content: Json): boolean {
  // El límite de la API se mide en UTF-8; Postgres aplica además pg_column_size.
  return Array.isArray(content) && new TextEncoder().encode(JSON.stringify(content)).byteLength <= 2097152;
}

export function documentTags(input: string): string[] | null {
  const tags = [...new Set(input.split(",").map((part) => part.trim().toLowerCase()).filter(Boolean))];
  return tags.length <= 20 && tags.every((tag) => Array.from(tag).length <= 40 && !tag.includes("\0"))
    ? tags : null;
}

export function documentTitle(title: string): string {
  return title.trim() || "Sin título";
}
