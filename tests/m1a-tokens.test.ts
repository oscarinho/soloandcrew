// M1a — Tokens personales de solo lectura (estilo N4: corre contra el Supabase
// local del job `db` de CI; sin SUPABASE_TEST_* se salta).
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

type Db = SupabaseClient;

// IDs fijos de supabase/seed.sql
const WS = "00000000-0000-0000-0000-0000000000b1";
const USER = {
  owner: "00000000-0000-0000-0000-0000000000a1",
  crmContractor: "00000000-0000-0000-0000-0000000000a5",
} as const;
const OWNER_AGENT_GRANT = "00000000-0000-0000-0000-0000000000e1";
const COMPANY_OTHER = "00000000-0000-0000-0000-000000000202"; // no asignada al contractor CRM

function b64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(sub: string, extra: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, ...extra }),
  );
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function asUser(sub: string, extra: Record<string, unknown> = {}): Db {
  return createClient(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub, extra)}` } },
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!hasDb)("M1a tokens personales", () => {
  let admin: Db;
  let anon: Db;
  const createdWorkspaces: string[] = [];
  const createdUsers: string[] = [];

  async function createToken(db: Db, ws: string, name: string, days = 30): Promise<{ token: string; grant: string }> {
    const { data, error } = await db.rpc("create_personal_token", { p_workspace: ws, p_name: name, p_days: days });
    expect(error).toBeNull();
    const token = data as string;
    expect(token).toMatch(/^sc_[0-9a-f]{64}$/);
    const g = await admin
      .from("agent_grant")
      .select("id, scopes")
      .eq("workspace_id", ws)
      .eq("name", name)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();
    expect(g.data!.scopes).toEqual(["read"]);
    return { token, grant: g.data!.id as string };
  }

  async function newUser(prefix: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${prefix}-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return data.user.id;
  }

  beforeAll(() => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
    anon = createClient(env.url, env.anonKey, { auth: noSession });
  });

  afterAll(async () => {
    // Las concesiones creadas en el seed tienen audit_event (inmutable): se dejan revocadas.
    await admin
      .from("agent_grant")
      .update({ revoked_at: new Date().toISOString() })
      .eq("workspace_id", WS)
      .like("name", "M1a %")
      .is("revoked_at", null);
    for (const ws of createdWorkspaces) await admin.from("workspace").delete().eq("id", ws);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("1. el owner crea un token y mcp_get_context funciona con la anon key", async () => {
    const { token, grant } = await createToken(asUser(USER.owner), WS, `M1a owner ${randomUUID()}`);
    const { data, error } = await anon.rpc("mcp_get_context", { p_token: token });
    expect(error).toBeNull();
    const ctx = data as { workspace_name: string; role: string; timezone: string; open_opportunities_by_stage: object };
    expect(ctx.role).toBe("owner");
    expect(ctx.workspace_name).toBe("Solo & Crew (prueba)");
    expect(typeof ctx.timezone).toBe("string");
    expect(ctx.open_opportunities_by_stage).toBeTypeOf("object");

    const audit = await admin
      .from("audit_event")
      .select("action")
      .eq("agent_grant_id", grant)
      .eq("action", "agent_token.create");
    expect(audit.data).toHaveLength(1);
  });

  it("2. un token inventado da error", async () => {
    const fake = `sc_${"ab".repeat(32)}`;
    for (const fn of ["mcp_get_context", "mcp_get_today", "mcp_list_follow_ups"]) {
      const { data, error } = await anon.rpc(fn, { p_token: fake });
      expect(data).toBeNull();
      expect(error?.code).toBe("28000");
    }
    expect((await anon.rpc("mcp_get_context", { p_token: "no-es-un-token" })).error?.code).toBe("28000");
  });

  it("3. tras revoked_at en el agent_grant, falla", async () => {
    const { token, grant } = await createToken(asUser(USER.owner), WS, `M1a revocado ${randomUUID()}`);
    expect((await anon.rpc("mcp_get_today", { p_token: token })).error).toBeNull();
    expect(
      (await admin.from("agent_grant").update({ revoked_at: new Date().toISOString() }).eq("id", grant)).error,
    ).toBeNull();
    expect((await anon.rpc("mcp_get_today", { p_token: token })).error?.code).toBe("28000");
  });

  it("4. tras revocar la membresía (trigger existente), falla", async () => {
    const owner = await newUser("m1a-owner");
    const member = await newUser("m1a-empleado");
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "M1a temporal", created_by: owner })).error).toBeNull();
    createdWorkspaces.push(ws);
    const mid = randomUUID();
    expect(
      (
        await admin.from("membership").insert([
          { id: randomUUID(), workspace_id: ws, user_id: owner, role: "owner", status: "active" },
          { id: mid, workspace_id: ws, user_id: member, role: "employee", status: "active" },
        ])
      ).error,
    ).toBeNull();

    const { token } = await createToken(asUser(member), ws, "M1a empleado");
    expect((await anon.rpc("mcp_get_context", { p_token: token })).error).toBeNull();
    expect((await admin.from("membership").update({ status: "revoked" }).eq("id", mid)).error).toBeNull();
    expect((await anon.rpc("mcp_get_context", { p_token: token })).error?.code).toBe("28000");
  });

  it("5. vencido, falla", async () => {
    const { token, grant } = await createToken(asUser(USER.owner), WS, `M1a vencido ${randomUUID()}`, 1);
    expect((await anon.rpc("mcp_list_follow_ups", { p_token: token })).error).toBeNull();
    const past = new Date(Date.now() - 60_000).toISOString();
    expect((await admin.from("agent_grant").update({ expires_at: past }).eq("id", grant)).error).toBeNull();
    expect((await anon.rpc("mcp_list_follow_ups", { p_token: token })).error?.code).toBe("28000");
  });

  it("6. el token del contractor solo devuelve lo que ve por RLS (nada de la empresa 0202)", async () => {
    const contractor = asUser(USER.crmContractor);
    const farFuture = "2999-12-31";

    // C3b (en paralelo) revoca un instante la membresía del contractor CRM, y el
    // trigger revoca sus concesiones: si coincide, se reintenta con un token nuevo.
    let result: { today: unknown; followUps: unknown; ctx: unknown } | null = null;
    for (let attempt = 0; attempt < 5 && !result; attempt++) {
      if (attempt > 0) await sleep(500);
      const { data: token } = await contractor.rpc("create_personal_token", {
        p_workspace: WS,
        p_name: `M1a contractor ${randomUUID()}`,
      });
      if (typeof token !== "string") continue;
      const [today, followUps, ctx] = await Promise.all([
        anon.rpc("mcp_get_today", { p_token: token, p_date: farFuture }),
        anon.rpc("mcp_list_follow_ups", { p_token: token, p_due_before: farFuture }),
        anon.rpc("mcp_get_context", { p_token: token }),
      ]);
      if (today.error || followUps.error || ctx.error) continue;
      result = { today: today.data, followUps: followUps.data, ctx: ctx.data };
    }
    expect(result).not.toBeNull();

    const ids = [
      ...(result!.today as { tasks: { id: string }[] }).tasks.map((t) => t.id),
      ...(result!.followUps as { follow_ups: { id: string }[] }).follow_ups.map((t) => t.id),
    ];
    expect(ids.length).toBeGreaterThan(0);

    const forbidden = await admin.from("task").select("id").eq("company_id", COMPANY_OTHER);
    const forbiddenIds = new Set((forbidden.data ?? []).map((t) => t.id as string));
    expect(forbiddenIds.size).toBeGreaterThan(0);

    const visible = await contractor.from("task").select("id").in("id", ids);
    expect(visible.error).toBeNull();
    const rlsIds = new Set((visible.data ?? []).map((t) => t.id as string));
    for (const id of ids) {
      expect(rlsIds.has(id)).toBe(true);
      expect(forbiddenIds.has(id)).toBe(false);
    }

    const ctx = result!.ctx as { role: string; open_opportunities_by_stage: Record<string, number> };
    expect(ctx.role).toBe("contractor");
    const opps = await contractor.from("opportunity").select("id").not("stage", "in", "(ganada,perdida)");
    const total = Object.values(ctx.open_opportunities_by_stage).reduce((a, b) => a + b, 0);
    expect(total).toBe((opps.data ?? []).length);
  });

  it("7. select sobre private.agent_token con authenticated falla", async () => {
    const res = await asUser(USER.owner).schema("private").from("agent_token").select("token_hash");
    expect(res.error).not.toBeNull();
    expect(res.data).toBeNull();
    const pub = await asUser(USER.owner).from("agent_token").select("token_hash");
    expect(pub.error).not.toBeNull();
  });

  it("8. un agente (JWT con agent_grant_id) no puede crear tokens", async () => {
    const agent = asUser(USER.owner, { agent_grant_id: OWNER_AGENT_GRANT });
    const { data, error } = await agent.rpc("create_personal_token", { p_workspace: WS, p_name: "M1a agente" });
    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("valida nombre, vigencia y membresía", async () => {
    const owner = asUser(USER.owner);
    expect((await owner.rpc("create_personal_token", { p_workspace: WS, p_name: "x", p_days: 0 })).error?.code).toBe(
      "22023",
    );
    expect((await owner.rpc("create_personal_token", { p_workspace: WS, p_name: "x", p_days: 366 })).error?.code).toBe(
      "22023",
    );
    expect((await owner.rpc("create_personal_token", { p_workspace: WS, p_name: "  " })).error?.code).toBe("22023");
    expect((await owner.rpc("create_personal_token", { p_workspace: randomUUID(), p_name: "x" })).error?.code).toBe(
      "42501",
    );
    expect((await anon.rpc("create_personal_token", { p_workspace: WS, p_name: "x" })).error).not.toBeNull();
  });
});
