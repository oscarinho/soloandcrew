// N5 — Equipo: invitaciones, aceptación, roles y quitar acceso (estilo N4:
// corre contra el Supabase local del job `db` de CI; sin SUPABASE_TEST_* se salta).
// Usa un workspace propio creado en la prueba; no toca las filas del seed.
import { createHash, createHmac, randomUUID } from "node:crypto";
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

describe.skipIf(!hasDb)("N5 equipo e invitaciones", () => {
  let admin: Db;
  let owner: Person;
  let ws: string;
  let ownerMembership: string;
  const tokens: string[] = [];
  const createdUsers: string[] = [];

  async function newPerson(prefix: string): Promise<Person> {
    const email = `n5-${prefix}-${randomUUID()}@example.test`;
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return { id: data.user.id, email, db: asUser(data.user.id, { email }) };
  }

  async function invite(email: string, role: Role): Promise<string> {
    const { data, error } = await owner.db.rpc("create_invitation", { p_workspace: ws, p_email: email, p_role: role });
    expect(error).toBeNull();
    const token = data as string;
    expect(token).toMatch(/^inv_[0-9a-f]{64}$/);
    tokens.push(token);
    return token;
  }

  async function membershipOf(userId: string) {
    const { data } = await admin
      .from("membership")
      .select("id, role, status")
      .eq("workspace_id", ws)
      .eq("user_id", userId)
      .maybeSingle();
    return data;
  }

  async function joined(prefix: string, role: Role): Promise<Person & { membership: string }> {
    const p = await newPerson(prefix);
    const token = await invite(p.email, role);
    const { error } = await p.db.rpc("accept_invitation", { p_token: token });
    expect(error).toBeNull();
    const m = await membershipOf(p.id);
    return { ...p, membership: m!.id };
  }

  beforeAll(async () => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
    owner = await newPerson("owner");
    const { data, error } = await owner.db.rpc("create_workspace", { p_name: `N5 ${randomUUID()}` });
    if (error || !data) throw new Error(`create_workspace: ${error?.message}`);
    ws = data;
    ownerMembership = (await membershipOf(owner.id))!.id;
  });

  afterAll(async () => {
    if (ws) await admin.from("workspace").delete().eq("id", ws);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("1. el owner crea una invitación: devuelve el token y la tabla solo guarda el hash", async () => {
    const email = `n5-uno-${randomUUID()}@example.test`;
    const token = await invite(email.toUpperCase(), "contractor");
    const { data } = await admin
      .from("invitation")
      .select("email, role, status, token_hash, expires_at")
      .eq("workspace_id", ws)
      .eq("email", email)
      .single();
    expect(data!.email).toBe(email);
    expect(data!.status).toBe("pending");
    expect(data!.token_hash).not.toBe(token);
    expect(data!.token_hash).not.toContain(token);
    expect(data!.token_hash).toBe(createHash("sha256").update(token).digest("hex"));
    const days = (new Date(data!.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
  });

  it("2. employee, contractor, viewer y un agente no pueden crear invitaciones", async () => {
    for (const role of ["employee", "contractor", "viewer"] as const) {
      const m = await joined(`no-${role}`, role);
      const { error } = await m.db.rpc("create_invitation", {
        p_workspace: ws,
        p_email: `n5-x-${randomUUID()}@example.test`,
        p_role: "viewer",
      });
      expect(error, role).not.toBeNull();
    }

    const { data: grant } = await admin
      .from("agent_grant")
      .insert({ workspace_id: ws, on_behalf_of: ownerMembership, name: "N5 agente", scopes: ["read", "propose"], created_by: owner.id })
      .select("id")
      .single();
    const agent = asUser(owner.id, { email: owner.email, agent_grant_id: grant!.id });
    const { error } = await agent.rpc("create_invitation", {
      p_workspace: ws,
      p_email: `n5-x-${randomUUID()}@example.test`,
      p_role: "viewer",
    });
    expect(error).not.toBeNull();
    await admin.from("agent_grant").update({ revoked_at: new Date().toISOString() }).eq("id", grant!.id);
  });

  it("3. aceptar con el email correcto crea la membresía activa con el rol; la segunda vez falla", async () => {
    const p = await newPerson("acepta");
    const token = await invite(p.email, "contractor");
    const first = await p.db.rpc("accept_invitation", { p_token: token });
    expect(first.error).toBeNull();
    expect(first.data).toBe(ws);
    expect(await membershipOf(p.id)).toMatchObject({ role: "contractor", status: "active" });

    const second = await p.db.rpc("accept_invitation", { p_token: token });
    expect(second.error?.message).toBe("invitation_invalid");
  });

  it("4. email distinto → invitation_email_mismatch; vencida → invitation_expired", async () => {
    const invited = `n5-otro-${randomUUID()}@example.test`;
    const token = await invite(invited, "viewer");
    const intruder = await newPerson("intruso");
    const res = await intruder.db.rpc("accept_invitation", { p_token: token });
    expect(res.error?.message).toBe("invitation_email_mismatch");
    expect(await membershipOf(intruder.id)).toBeNull();

    const late = await newPerson("tarde");
    const lateToken = await invite(late.email, "viewer");
    await admin
      .from("invitation")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("workspace_id", ws)
      .eq("email", late.email);
    const expired = await late.db.rpc("accept_invitation", { p_token: lateToken });
    expect(expired.error?.message).toBe("invitation_expired");
    expect(await membershipOf(late.id)).toBeNull();
  });

  it("5. el único owner no puede degradarse ni revocarse", async () => {
    const demote = await owner.db.rpc("set_member_role", { p_membership: ownerMembership, p_role: "employee" });
    expect(demote.error).not.toBeNull();
    const revoke = await owner.db.rpc("revoke_member", { p_membership: ownerMembership });
    expect(revoke.error).not.toBeNull();
    expect(await membershipOf(owner.id)).toMatchObject({ role: "owner", status: "active" });

    // Cambio de rol normal sí funciona, y un no-owner no puede hacerlo.
    const m = await joined("rol", "contractor");
    expect((await owner.db.rpc("set_member_role", { p_membership: m.membership, p_role: "viewer" })).error).toBeNull();
    expect(await membershipOf(m.id)).toMatchObject({ role: "viewer", status: "active" });
    expect((await m.db.rpc("set_member_role", { p_membership: m.membership, p_role: "employee" })).error).not.toBeNull();
    expect((await owner.db.rpc("set_member_role", { p_membership: m.membership, p_role: "owner" })).error).not.toBeNull();
  });

  it("6. quitar el acceso a un miembro revoca sus agent_grant", async () => {
    const m = await joined("revocar", "employee");
    const { data: grant } = await admin
      .from("agent_grant")
      .insert({ workspace_id: ws, on_behalf_of: m.membership, name: "N5 agente miembro", scopes: ["read"], created_by: m.id })
      .select("id")
      .single();
    const { error } = await owner.db.rpc("revoke_member", { p_membership: m.membership });
    expect(error).toBeNull();
    expect(await membershipOf(m.id)).toMatchObject({ status: "revoked" });
    const { data: after } = await admin.from("agent_grant").select("revoked_at").eq("id", grant!.id).single();
    expect(after!.revoked_at).not.toBeNull();

    // Ya no ve el espacio.
    const { data: visible } = await m.db.from("workspace").select("id").eq("id", ws);
    expect(visible).toEqual([]);
  });

  it("7. audit_event registra las acciones y ningún evento contiene un token", async () => {
    const { data } = await admin.from("audit_event").select("action, metadata").eq("workspace_id", ws);
    const actions = new Set((data ?? []).map((e) => e.action));
    for (const a of ["invitation.create", "invitation.accept", "membership.revoke", "membership.role_change"]) {
      expect(actions.has(a), a).toBe(true);
    }
    const dump = JSON.stringify(data);
    expect(tokens.length).toBeGreaterThan(0);
    for (const t of tokens) expect(dump).not.toContain(t);
    expect(dump).not.toContain("inv_");
  });

  it("8. el owner no puede insertar ni actualizar invitation directo por el Data API", async () => {
    const ins = await owner.db.from("invitation").insert({
      workspace_id: ws,
      email: `n5-directo-${randomUUID()}@example.test`,
      role: "employee",
      token_hash: randomUUID(),
      invited_by: owner.id,
    });
    expect(ins.error).not.toBeNull();

    const upd = await owner.db
      .from("invitation")
      .update({ expires_at: new Date(Date.now() + 365 * 86_400_000).toISOString() })
      .eq("workspace_id", ws)
      .select("id");
    expect(upd.error).not.toBeNull();

    const del = await owner.db.from("invitation").delete().eq("workspace_id", ws).select("id");
    expect(del.error).not.toBeNull();
  });

  it("9. un update directo que deja el espacio sin owner activo falla (trigger)", async () => {
    const res = await owner.db
      .from("membership")
      .update({ role: "employee" })
      .eq("id", ownerMembership)
      .select("id");
    expect(res.error).not.toBeNull();
    const res2 = await owner.db
      .from("membership")
      .update({ status: "revoked" })
      .eq("id", ownerMembership)
      .select("id");
    expect(res2.error).not.toBeNull();
    expect(await membershipOf(owner.id)).toMatchObject({ role: "owner", status: "active" });
  });

  it("10. dos aceptaciones simultáneas con el mismo token: solo una crea membresía", async () => {
    const p = await newPerson("carrera");
    const token = await invite(p.email, "viewer");
    const results = await Promise.all([
      p.db.rpc("accept_invitation", { p_token: token }),
      p.db.rpc("accept_invitation", { p_token: token }),
    ]);
    const ok = results.filter((r) => !r.error);
    expect(ok).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.message).toBe("invitation_invalid");
    const { data } = await admin.from("membership").select("id").eq("workspace_id", ws).eq("user_id", p.id);
    expect(data).toHaveLength(1);
  });

  it("11. aislamiento: el owner de otro espacio no puede tocar invitaciones ni miembros de este", async () => {
    const other = await newPerson("otro-owner");
    const { data: wsB, error: wsErr } = await other.db.rpc("create_workspace", { p_name: `N5 B ${randomUUID()}` });
    expect(wsErr).toBeNull();
    try {
      const pendingEmail = `n5-aisla-${randomUUID()}@example.test`;
      await invite(pendingEmail, "viewer");
      const { data: inv } = await admin
        .from("invitation")
        .select("id")
        .eq("workspace_id", ws)
        .eq("email", pendingEmail)
        .single();
      const m = await joined("aisla", "employee");

      const created = await other.db.rpc("create_invitation", {
        p_workspace: ws,
        p_email: `n5-ajeno-${randomUUID()}@example.test`,
        p_role: "employee",
      });
      expect(created.error).not.toBeNull();
      expect((await other.db.rpc("revoke_invitation", { p_invitation: inv!.id })).error).not.toBeNull();
      expect((await other.db.rpc("set_member_role", { p_membership: m.membership, p_role: "viewer" })).error).not.toBeNull();
      expect((await other.db.rpc("revoke_member", { p_membership: m.membership })).error).not.toBeNull();

      // No ve filas de invitation de este espacio.
      const { data: seen } = await other.db.from("invitation").select("id").eq("workspace_id", ws);
      expect(seen).toEqual([]);

      // Nada cambió.
      const { data: invAfter } = await admin.from("invitation").select("status").eq("id", inv!.id).single();
      expect(invAfter!.status).toBe("pending");
      expect(await membershipOf(m.id)).toMatchObject({ role: "employee", status: "active" });
      const { data: foreign } = await admin
        .from("invitation")
        .select("id")
        .eq("workspace_id", ws)
        .like("email", "n5-ajeno-%");
      expect(foreign).toEqual([]);

      // Un miembro revocado tampoco puede invitar.
      expect((await owner.db.rpc("revoke_member", { p_membership: m.membership })).error).toBeNull();
      const afterRevoke = await m.db.rpc("create_invitation", {
        p_workspace: ws,
        p_email: `n5-ajeno-${randomUUID()}@example.test`,
        p_role: "viewer",
      });
      expect(afterRevoke.error).not.toBeNull();
    } finally {
      if (wsB) await admin.from("workspace").delete().eq("id", wsB);
    }
  });
});
