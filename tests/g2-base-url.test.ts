import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GENERATION_BASE_URLS } from "@/lib/generacion/base-url";

const MIGRATION = "supabase/migrations/20261130150454_generacion_anthropic_google.sql";

describe("G2 base-url alineada con la migración", () => {
  it("la lista de base-url.ts coincide con private.gen_normalize_base_url", () => {
    const sql = readFileSync(MIGRATION, "utf8");
    const urls = [...sql.matchAll(/when '(https:\/\/[^']+)' then normalized/g)].map((match) => match[1]);
    expect(urls).toEqual([...GENERATION_BASE_URLS]);
  });
});
