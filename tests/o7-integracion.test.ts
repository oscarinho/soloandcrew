// O7 — FK de gen_output a media_asset: la imagen generada vive en la Biblioteca.
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/types";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

type Db = SupabaseClient<Database>;

// IDs fijos de supabase/seed.sql
const WS = "00000000-0000-0000-0000-0000000000b1";
const OWNER = "00000000-0000-0000-0000-0000000000a1";

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function signJwt(sub: string): string {
  const now = Math.floor(Date.now() / 1000);
  const enc = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = enc({ alg: "HS256", typ: "JWT" });
  const payload = enc({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 });
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const owner = (): Db => createClient<Database>(env.url, env.anonKey, {
  auth: noSession, global: { headers: { Authorization: `Bearer ${signJwt(OWNER)}` } },
});
const admin = (): Db => createClient<Database>(env.url, env.serviceKey, { auth: noSession });

describe.skipIf(!hasDb)("O7 · generación conectada con la Biblioteca", () => {
  it("la imagen generada queda como media_asset generated y se borra en cascada desde la Biblioteca", async () => {
    const db = owner();
    const id = randomUUID();
    const record = await db.rpc("gen_record_image", {
      p_workspace: WS, p_id: id, p_model: "modelo-imagen", p_title: "Imagen O7", p_mime: "image/png",
      p_bytes: 68, p_meta: { prompt: "imagen", model: "modelo-imagen", size: "1024x1024" },
    });
    expect(record.error).toBeNull();
    expect(record.data).toBe("media-library");

    const output = await db.from("gen_output").select("media_asset_id").eq("id", id).single();
    expect(output.data?.media_asset_id).toBe(id);
    const asset = await db.from("media_asset").select("origin, kind").eq("workspace_id", WS).eq("id", id).single();
    expect(asset.data).toEqual({ origin: "generated", kind: "image" });

    expect((await db.from("media_asset").delete().eq("workspace_id", WS).eq("id", id)).error).toBeNull();
    expect((await db.from("gen_output").select("id").eq("id", id)).data).toEqual([]);
  });

  it("rechaza un media_asset_id que no existe en el mismo espacio", async () => {
    const { error } = await admin().from("gen_output").insert({
      workspace_id: WS, kind: "text", provider: "openai_compatible", model: "m", title: "Sin medio",
      body: "texto", media_asset_id: randomUUID(),
    });
    expect(error?.code).toBe("23503");
  });
});
