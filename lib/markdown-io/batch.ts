import type { Json } from "@/lib/supabase/types";

export type ImportDraft = {
  key: string;
  parentId: string | null;
  title: string;
  tags: string[];
  position: number;
  content: Json;
};

export type ImportFinish = { key: string; id: string; version: number; content: Json; tags: string[]; title: string };

export type ImportBatch =
  | { phase: "create"; update: boolean; rows: ImportDraft[] }
  | { phase: "finish"; rows: ImportFinish[] };

export type ImportResult = {
  key: string;
  status: "created" | "pending" | "updated" | "skipped";
  id?: string;
  version?: number;
  reason?: string;
};

export const importBatchSize = 20;
export const importBatchBytes = 4 * 1024 * 1024;

export function validImportKey(key: unknown): key is string {
  return typeof key === "string" && /^(obsidian|notion):.+$/.test(key) &&
    !/\p{Cc}/u.test(key) && Array.from(key).length <= 512;
}

export function splitImportBatch<T>(items: T[]): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const item of items) {
    const size = encoder.encode(JSON.stringify(item)).length + 1;
    if (current.length === importBatchSize || (current.length && bytes + size > importBatchBytes)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length) batches.push(current);
  return batches;
}
