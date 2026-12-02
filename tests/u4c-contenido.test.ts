import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { contentStatusCounts } from "@/lib/content/presentation";
import { CONTENT_STATUSES } from "@/lib/content/validation";
import type { Database } from "@/lib/supabase/types";

describe("U4c · conteos de Contenido", () => {
  it("muestra los cinco estados cuando no hay piezas", () => {
    expect(contentStatusCounts([])).toEqual({ idea: 0, borrador: 0, revision: 0, aprobado: 0, publicado: 0 });
  });

  it("coloca un resultado en su estado", () => {
    expect(contentStatusCounts([{ status: "revision", count: 1 }])).toMatchObject({ idea: 0, revision: 1 });
  });

  it("conserva los conteos completos aunque la lista muestre un solo estado", () => {
    const counts = contentStatusCounts([
      { status: "idea", count: 307 },
      { status: "revision", count: 2 },
      { status: "publicado", count: 15 },
    ]);
    expect(counts).toEqual({ idea: 307, borrador: 0, revision: 2, aprobado: 0, publicado: 15 });
  });

  it("distingue una lectura fallida de un estado vacío", () => {
    expect(contentStatusCounts([{ status: "idea", count: null }])).toMatchObject({ idea: null, revision: 0 });
  });
});

const url = process.env.SUPABASE_TEST_URL ?? "";
const key = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const secret = process.env.SUPABASE_TEST_JWT_SECRET ?? "";
const workspace = "00000000-0000-0000-0000-0000000000b1";
const own = "00000000-0000-0000-0000-000000000401";
const assigned = "00000000-0000-0000-0000-000000000402";

function session(sub: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = encode({ typ: "JWT", alg: "HS256" }) + "." + encode({
    sub, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 300,
  });
  const sig = createHmac("sha256", secret).update(token).digest("base64url");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: "Bearer " + token + "." + sig } },
  });
}

describe.skipIf(!(url && key && secret))("U4c · alcance de los conteos bajo RLS", () => {
  it.each([
    ["owner", "a1", true],
    ["employee", "a2", true],
    ["contractor asignado", "a5", false],
    ["viewer", "a4", false],
  ] as const)("%s solo cuenta las piezas que puede listar", async (_role, suffix, seesPrivate) => {
    const db = session("00000000-0000-0000-0000-0000000000" + suffix);
    const { data, error } = await db.from("content_piece").select("id,status").eq("workspace_id", workspace);
    expect(error).toBeNull();
    expect(data?.some(({ id }) => id === assigned)).toBe(true);
    expect(data?.some(({ id }) => id === own)).toBe(seesPrivate);

    const counts = await Promise.all(CONTENT_STATUSES.map(async (status) => {
      const result = await db.from("content_piece").select("id", { head: true, count: "exact" })
        .eq("workspace_id", workspace).eq("status", status);
      expect(result.error).toBeNull();
      return { status, count: result.count };
    }));
    expect(contentStatusCounts(counts)).toEqual(contentStatusCounts(CONTENT_STATUSES.map((status) => ({
      status, count: (data ?? []).filter((piece) => piece.status === status).length,
    }))));
  });
});
