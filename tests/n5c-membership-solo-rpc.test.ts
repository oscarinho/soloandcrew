// N5c — Membership solo por RPC: el Data API no escribe membership.
// Estilo N5/N4: JWT firmados; sin SUPABASE_TEST_* se salta.
// Workspace propio; filas creadas se borran al final con service role.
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
type Role = Database["public"]["Enums"]["member_role"];
type Person = { id: string; email: string; db: Db };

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
  return createClient<Database>(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub, extra)}` } },
  });
}

describe.skipIf(!hasDb)("N5c membership solo por RPC", () => {
  let admin: Db;
  let owner: Person;
  let ws: string;
  let ownerMembership: string;
  let employee: Person & { membership: string };
  const createdUsers: string[] = [];
  const createdWorkspaces: string[] = [];

  async function newPerson(prefix: string): Promise<Person> {
    const email = `n5c-${prefix}-${randomUUID()}@example.test`;
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return { id: data.user.id, email, db: asUser(data.user.id, { email }) };
  }

  async function membershipOf(workspaceId: string, userId: string) {
    const { data } = await admin
      .from("membership")
      .select("id, role, status")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    return data;
  }

  async function inviteAndJoin(prefix: string, role: Role): Promise<Person & { membership: string }> {
    const p = await newPerson(prefix);
    const { data: token, error } = await owner.db.rpc("create_invitation", {
      p_workspace: ws,
      p_email: p.email,
      p_role: role,
    });
    expect(error).toBeNull();
    const accept = await p.db.rpc("accept_invitation", { p_token: token as string });
    expect(accept.error).toBeNull();
    const m = await membershipOf(ws, p.id);
    return { ...p, membership: m!.id };
  }

  beforeAll(async () => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
    owner = await newPerson("owner");
    const { data, error } = await owner.db.rpc("create_workspace", { p_name: `N5c ${randomUUID()}` });
    if (error || !data) throw new Error(`create_workspace: ${error?.message}`);
    ws = data;
    createdWorkspaces.push(ws);
    ownerMembership = (await membershipOf(ws, owner.id))!.id;
    employee = await inviteAndJoin("employee", "employee");
  });

  afterAll(async () => {
    for (const id of createdWorkspaces) await admin.from("workspace").delete().eq("id", id);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("1. el owner no puede promover a owner por UPDATE del Data API", async () => {
    const before = await membershipOf(ws, employee.id);
    expect(before).toMatchObject({ role: "employee", status: "active" });

    const res = await owner.db
      .from("membership")
      .update({ role: "owner" })
      .eq("id", employee.membership)
      .select("id");

    expect(res.error !== null || (res.data?.length ?? 0) === 0).toBe(true);
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "employee", status: "active" });
  });

  it("2. el owner no puede INSERT una membresía viewer/owner activa por el Data API", async () => {
    for (const role of ["viewer", "owner"] as const) {
      const p = await newPerson(`ins-${role}`);
      const res = await owner.db.from("membership").insert({
        workspace_id: ws,
        user_id: p.id,
        role,
        status: "active",
      });
      expect(res.error, role).not.toBeNull();
      expect(await membershipOf(ws, p.id)).toBeNull();
    }
  });

  it("3. set_member_role pasa employee a viewer/contractor y rechaza owner", async () => {
    const toViewer = await owner.db.rpc("set_member_role", {
      p_membership: employee.membership,
      p_role: "viewer",
    });
    expect(toViewer.error).toBeNull();
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "viewer", status: "active" });

    const toContractor = await owner.db.rpc("set_member_role", {
      p_membership: employee.membership,
      p_role: "contractor",
    });
    expect(toContractor.error).toBeNull();
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "contractor", status: "active" });

    // Restaurar a employee para el resto de casos.
    const back = await owner.db.rpc("set_member_role", {
      p_membership: employee.membership,
      p_role: "employee",
    });
    expect(back.error).toBeNull();

    const toOwner = await owner.db.rpc("set_member_role", {
      p_membership: employee.membership,
      p_role: "owner",
    });
    expect(toOwner.error).not.toBeNull();
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "employee", status: "active" });
  });

  it("4. revoke_member y accept_invitation siguen funcionando", async () => {
    const toRevoke = await inviteAndJoin("revocar", "viewer");
    const rev = await owner.db.rpc("revoke_member", { p_membership: toRevoke.membership });
    expect(rev.error).toBeNull();
    expect(await membershipOf(ws, toRevoke.id)).toMatchObject({ status: "revoked" });

    const joiner = await newPerson("acepta");
    const { data: token, error: invErr } = await owner.db.rpc("create_invitation", {
      p_workspace: ws,
      p_email: joiner.email,
      p_role: "viewer",
    });
    expect(invErr).toBeNull();
    const accept = await joiner.db.rpc("accept_invitation", { p_token: token as string });
    expect(accept.error).toBeNull();
    expect(await membershipOf(ws, joiner.id)).toMatchObject({ role: "viewer", status: "active" });
  });

  it("5. employee, viewer y agente no escriben membership", async () => {
    const viewer = await inviteAndJoin("viewer-write", "viewer");

    for (const actor of [employee, viewer] as const) {
      const upd = await actor.db
        .from("membership")
        .update({ role: "owner" })
        .eq("id", employee.membership)
        .select("id");
      expect(upd.error !== null || (upd.data?.length ?? 0) === 0).toBe(true);

      const ins = await actor.db.from("membership").insert({
        workspace_id: ws,
        user_id: (await newPerson(`victim-${actor.email.slice(0, 8)}`)).id,
        role: "viewer",
        status: "active",
      });
      expect(ins.error).not.toBeNull();
    }

    const { data: grant } = await admin
      .from("agent_grant")
      .insert({
        workspace_id: ws,
        on_behalf_of: ownerMembership,
        name: "N5c agente",
        scopes: ["read", "propose"],
        created_by: owner.id,
      })
      .select("id")
      .single();
    const agent = asUser(owner.id, { email: owner.email, agent_grant_id: grant!.id });

    const agentUpd = await agent
      .from("membership")
      .update({ role: "owner" })
      .eq("id", employee.membership)
      .select("id");
    expect(agentUpd.error !== null || (agentUpd.data?.length ?? 0) === 0).toBe(true);

    const agentIns = await agent.from("membership").insert({
      workspace_id: ws,
      user_id: (await newPerson("agent-ins")).id,
      role: "viewer",
      status: "active",
    });
    expect(agentIns.error).not.toBeNull();

    await admin.from("agent_grant").update({ revoked_at: new Date().toISOString() }).eq("id", grant!.id);
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "employee", status: "active" });
  });

  it("6. aislamiento: el owner no toca membresías de otro workspace", async () => {
    const other = await newPerson("otro-owner");
    const { data: wsB, error: wsErr } = await other.db.rpc("create_workspace", {
      p_name: `N5c B ${randomUUID()}`,
    });
    expect(wsErr).toBeNull();
    createdWorkspaces.push(wsB!);

    const upd = await other.db
      .from("membership")
      .update({ role: "owner" })
      .eq("id", employee.membership)
      .select("id");
    expect(upd.error !== null || (upd.data?.length ?? 0) === 0).toBe(true);
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "employee", status: "active" });

    const foreignUser = await newPerson("ajeno-ws");
    const ins = await other.db.from("membership").insert({
      workspace_id: ws,
      user_id: foreignUser.id,
      role: "viewer",
      status: "active",
    });
    expect(ins.error).not.toBeNull();
    expect(await membershipOf(ws, foreignUser.id)).toBeNull();

    // Tampoco por RPC.
    expect(
      (await other.db.rpc("set_member_role", { p_membership: employee.membership, p_role: "viewer" })).error,
    ).not.toBeNull();
    expect(
      (await other.db.rpc("revoke_member", { p_membership: employee.membership })).error,
    ).not.toBeNull();
    expect(await membershipOf(ws, employee.id)).toMatchObject({ role: "employee", status: "active" });
  });
});
