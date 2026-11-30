// S1 — Las mcp_* usan el rol vigente del miembro en cada llamada (estilo M1a:
// corre contra el Supabase local del job `db` de CI; sin SUPABASE_TEST_* se salta).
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

function b64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(sub: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 }),
  );
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function asUser(sub: string): Db {
  return createClient(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub)}` } },
  });
}

type FollowUp = { id: string; opportunity_id: string | null };
type Context = { role: string; open_opportunities_by_stage: Record<string, number> };

describe.skipIf(!hasDb)("S1 rol vigente en MCP", () => {
  let admin: Db;
  let anon: Db;
  const createdUsers: string[] = [];
  let ws = "";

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
    if (ws) await admin.from("workspace").delete().eq("id", ws);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("employee → viewer → revoked: cada llamada usa la membresía actual", async () => {
    const owner = await newUser("s1-owner");
    const member = await newUser("s1-empleado");
    ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "S1 temporal", created_by: owner })).error).toBeNull();
    const mid = randomUUID();
    expect(
      (
        await admin.from("membership").insert([
          { id: randomUUID(), workspace_id: ws, user_id: owner, role: "owner", status: "active" },
          { id: mid, workspace_id: ws, user_id: member, role: "employee", status: "active" },
        ])
      ).error,
    ).toBeNull();

    // Oportunidad sin empresa (solo owner/employee la ven) con un seguimiento sin asignar.
    const contact = randomUUID();
    const opp = randomUUID();
    const task = randomUUID();
    const today = new Date().toISOString().slice(0, 10);
    expect(
      (await admin.from("contact").insert({ id: contact, workspace_id: ws, full_name: "S1 contacto" })).error,
    ).toBeNull();
    expect(
      (await admin.from("opportunity").insert({ id: opp, workspace_id: ws, contact_id: contact, title: "S1 oportunidad" }))
        .error,
    ).toBeNull();
    expect(
      (
        await admin
          .from("task")
          .insert({ id: task, workspace_id: ws, title: "S1 seguimiento", due_on: today, opportunity_id: opp })
      ).error,
    ).toBeNull();

    const { data: token, error } = await asUser(member).rpc("create_personal_token", {
      p_workspace: ws,
      p_name: "S1 empleado",
    });
    expect(error).toBeNull();
    expect(typeof token).toBe("string");

    const call = async () => {
      const f = await anon.rpc("mcp_list_follow_ups", { p_token: token });
      const c = await anon.rpc("mcp_get_context", { p_token: token });
      return { f, c };
    };
    const openCount = (ctx: Context) => Object.values(ctx.open_opportunities_by_stage).reduce((a, b) => a + b, 0);

    // employee: ve la oportunidad sin empresa.
    let { f, c } = await call();
    expect(f.error).toBeNull();
    expect(c.error).toBeNull();
    const items = (f.data as { follow_ups: FollowUp[] }).follow_ups;
    expect(items.find((i) => i.id === task)?.opportunity_id).toBe(opp);
    expect((c.data as Context).role).toBe("employee");
    expect(openCount(c.data as Context)).toBe(1);

    // viewer: con el mismo token ya no la ve.
    expect((await admin.from("membership").update({ role: "viewer" }).eq("id", mid)).error).toBeNull();
    ({ f, c } = await call());
    expect(f.error).toBeNull();
    expect(c.error).toBeNull();
    const after = (f.data as { follow_ups: FollowUp[] }).follow_ups;
    expect(after.some((i) => i.id === task || i.opportunity_id === opp)).toBe(false);
    expect((c.data as Context).role).toBe("viewer");
    expect(openCount(c.data as Context)).toBe(0);

    // revoked: el token deja de servir.
    expect((await admin.from("membership").update({ status: "revoked" }).eq("id", mid)).error).toBeNull();
    ({ f, c } = await call());
    expect(f.error?.code).toBe("28000");
    expect(c.error?.code).toBe("28000");
  });
});
