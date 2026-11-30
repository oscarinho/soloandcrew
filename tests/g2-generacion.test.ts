import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/types";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

type Db = SupabaseClient<Database>;

const WS = "00000000-0000-0000-0000-0000000000b1";
const USER = {
  owner: "00000000-0000-0000-0000-0000000000a1",
  employee: "00000000-0000-0000-0000-0000000000a2",
  contractor: "00000000-0000-0000-0000-0000000000a3",
  viewer: "00000000-0000-0000-0000-0000000000a4",
} as const;

function b64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(sub: string, agentGrantId?: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600,
      ...(agentGrantId ? { agent_grant_id: agentGrantId } : {}),
    }),
  );
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function asUser(sub: string, agentGrantId?: string): Db {
  return createClient<Database>(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub, agentGrantId)}` } },
  });
}

const KEY = "sk-test-not-a-real-key-g2a1";
const ANTHROPIC_URL = "https://api.anthropic.com/v1";
const GOOGLE_URL = "https://generativelanguage.googleapis.com/v1beta";

describe.skipIf(!hasDb)("G2 · Anthropic y Google en generación", () => {
  let admin: Db;
  const agents = new Set<string>();

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    const owner = asUser(USER.owner);
    await owner.rpc("gen_delete_api_key", { p_workspace: WS, p_provider: "anthropic" });
    await owner.rpc("gen_delete_api_key", { p_workspace: WS, p_provider: "google" });
    if (agents.size) await admin.from("agent_grant").delete().in("id", [...agents]);
  });

  it("guarda anthropic y google forzando su base_url; rechaza elevenlabs", async () => {
    const owner = asUser(USER.owner);
    const anthropic = await owner.rpc("gen_save_api_key", {
      p_workspace: WS, p_provider: "anthropic", p_key: KEY, p_base_url: "https://example.test/ignore",
    });
    expect(anthropic.error).toBeNull();
    expect(anthropic.data).toBe("g2a1");

    const googleKey = `${KEY}zz`;
    const google = await owner.rpc("gen_save_api_key", {
      p_workspace: WS, p_provider: "google", p_key: googleKey, p_base_url: "",
    });
    expect(google.error).toBeNull();
    expect(google.data).toBe("a1zz");

    const { data: rows } = await owner.from("gen_credential")
      .select("provider, base_url, key_last4")
      .eq("workspace_id", WS)
      .in("provider", ["anthropic", "google"]);
    expect(rows).toEqual(expect.arrayContaining([
      { provider: "anthropic", base_url: ANTHROPIC_URL, key_last4: "g2a1" },
      { provider: "google", base_url: GOOGLE_URL, key_last4: "a1zz" },
    ]));
    expect(JSON.stringify(rows).includes(KEY)).toBe(false);

    const eleven = await owner.rpc("gen_save_api_key", {
      p_workspace: WS, p_provider: "elevenlabs", p_key: KEY, p_base_url: ANTHROPIC_URL,
    });
    expect(eleven.error?.message).toMatch(/Proveedor no implementado|P0001|22023|deny|denied/i);
  });

  it("employee, contractor, viewer y agente no guardan keys de anthropic", async () => {
    for (const role of ["employee", "contractor", "viewer"] as const) {
      const result = await asUser(USER[role]).rpc("gen_save_api_key", {
        p_workspace: WS, p_provider: "anthropic", p_key: KEY, p_base_url: ANTHROPIC_URL,
      });
      expect(result.error?.code).toBe("42501");
    }

    const grantId = randomUUID();
    expect((await admin.from("agent_grant").insert({
      id: grantId,
      workspace_id: WS,
      on_behalf_of: "00000000-0000-0000-0000-0000000000c2",
      scopes: ["read"],
      name: "g2-agent",
      created_by: USER.owner,
    })).error).toBeNull();
    agents.add(grantId);

    const agent = await asUser(USER.employee, grantId).rpc("gen_save_api_key", {
      p_workspace: WS, p_provider: "google", p_key: KEY, p_base_url: GOOGLE_URL,
    });
    expect(agent.error?.code).toBe("42501");
  });

  it("gen_complete_image con anthropic → unsupported_kind y fila en gen_usage", async () => {
    const owner = asUser(USER.owner);
    await owner.rpc("gen_save_api_key", {
      p_workspace: WS, p_provider: "anthropic", p_key: KEY, p_base_url: ANTHROPIC_URL,
    });

    const before = await owner.from("gen_usage").select("id").eq("workspace_id", WS).eq("provider", "anthropic");
    const prior = new Set((before.data ?? []).map((row) => row.id));

    const image = await owner.rpc("gen_complete_image", {
      p_workspace: WS,
      p_provider: "anthropic",
      p_model: "claude-test",
      p_prompt: "Una imagen",
      p_size: "1024x1024",
    });
    expect(image.error).toBeNull();
    expect(image.data).toEqual({ error: "unsupported_kind" });
    expect(JSON.stringify(image.data).includes(KEY)).toBe(false);

    const after = await owner.from("gen_usage")
      .select("id, error_code, status, kind, provider")
      .eq("workspace_id", WS)
      .eq("provider", "anthropic")
      .eq("error_code", "unsupported_kind");
    const created = (after.data ?? []).filter((row) => !prior.has(row.id));
    expect(created.length).toBeGreaterThanOrEqual(1);
    expect(created[0]).toMatchObject({
      status: "error", kind: "image", provider: "anthropic", error_code: "unsupported_kind",
    });
  });

  it("sin key real, gen_complete_text no filtra la clave", async () => {
    const owner = asUser(USER.owner);
    await owner.rpc("gen_delete_api_key", { p_workspace: WS, p_provider: "google" });
    const missing = await owner.rpc("gen_complete_text", {
      p_workspace: WS, p_provider: "google", p_model: "gemini-2.0-flash", p_prompt: "Hola",
    });
    expect(missing.error).toBeNull();
    expect(missing.data).toEqual({ error: "credential_missing" });

    await owner.rpc("gen_save_api_key", {
      p_workspace: WS, p_provider: "google", p_key: KEY, p_base_url: GOOGLE_URL,
    });
    const withKey = await owner.rpc("gen_complete_text", {
      p_workspace: WS, p_provider: "google", p_model: "gemini-2.0-flash", p_prompt: "Hola",
    });
    expect(withKey.error).toBeNull();
    const payload = withKey.data as { error?: string; text?: string } | null;
    expect(payload && typeof payload === "object").toBe(true);
    expect(payload?.text ?? payload?.error).toBeTruthy();
    expect(JSON.stringify(payload).includes(KEY)).toBe(false);
    if (payload?.error) {
      expect(["credential_missing", "provider_rejected", "provider_unavailable", "invalid_response"]).toContain(payload.error);
    }
  });
});
