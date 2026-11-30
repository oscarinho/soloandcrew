// N4 — Pruebas de RLS por rol y de aprobaciones (matriz de docs/specs/G4-matriz-permisos.md).
// Corren contra el Supabase local que levanta el job `db` de CI. Sin SUPABASE_TEST_* se saltan.
// Los usuarios del seed no tienen contraseña: firmamos JWT HS256 con SUPABASE_TEST_JWT_SECRET.
// Cada prueba usa datos propios con ids únicos; audit_event es inmutable y no se limpia.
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
type MemberRole = Database["public"]["Enums"]["member_role"];

// IDs fijos de supabase/seed.sql
const WS = "00000000-0000-0000-0000-0000000000b1";
const USER = {
  owner: "00000000-0000-0000-0000-0000000000a1",
  employee: "00000000-0000-0000-0000-0000000000a2",
  contractor: "00000000-0000-0000-0000-0000000000a3",
  viewer: "00000000-0000-0000-0000-0000000000a4",
} as const;
const MEMBER = {
  owner: "00000000-0000-0000-0000-0000000000c1",
  employee: "00000000-0000-0000-0000-0000000000c2",
  contractor: "00000000-0000-0000-0000-0000000000c3",
  viewer: "00000000-0000-0000-0000-0000000000c4",
} as const;
const AGENT = {
  employee: "00000000-0000-0000-0000-0000000000e2",
  contractor: "00000000-0000-0000-0000-0000000000e3",
} as const;
const PROJECT_ASSIGNED = "00000000-0000-0000-0000-0000000000f1";
const PROJECT_OTHER = "00000000-0000-0000-0000-0000000000f2";

function b64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(sub: string, agentGrantId?: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      sub,
      role: "authenticated",
      aud: "authenticated",
      iat: now,
      exp: now + 3600,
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

describe.skipIf(!hasDb)("RLS por rol (G4)", () => {
  let admin: Db;
  // Datos propios de esta corrida, para limpiar al final (salvo lo que audit_event fija).
  const createdUsers: string[] = [];
  const createdWorkspaces: string[] = [];
  const createdMemberships: string[] = [];
  const createdProposals: string[] = [];

  async function newUser(label: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({
      email: `n4-${label}-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return data.user.id;
  }

  async function newMembership(ws: string, userId: string, role: MemberRole): Promise<string> {
    const id = randomUUID();
    const { error } = await admin
      .from("membership")
      .insert({ id, workspace_id: ws, user_id: userId, role, status: "active" });
    if (error) throw new Error(`membership: ${error.message}`);
    createdMemberships.push(id);
    return id;
  }

  async function newProposal(opts: {
    type: string;
    proposedBy: string;
    resourceId?: string;
    ws?: string;
  }): Promise<string> {
    const id = randomUUID();
    const { error } = await admin.from("change_proposal").insert({
      id,
      workspace_id: opts.ws ?? WS,
      proposal_type: opts.type,
      resource_type: "project",
      resource_id: opts.resourceId ?? PROJECT_ASSIGNED,
      payload: { n4: true },
      proposed_by: opts.proposedBy,
    });
    if (error) throw new Error(`change_proposal: ${error.message}`);
    createdProposals.push(id);
    return id;
  }

  async function newAgentGrant(onBehalfOf: string, createdBy: string, scopes: string[]): Promise<string> {
    const id = randomUUID();
    const { error } = await admin.from("agent_grant").insert({
      id,
      workspace_id: WS,
      on_behalf_of: onBehalfOf,
      name: `N4 ${scopes.join("+")}`,
      scopes,
      created_by: createdBy,
    });
    if (error) throw new Error(`agent_grant: ${error.message}`);
    return id;
  }

  async function proposalStatus(id: string): Promise<string | undefined> {
    const { data } = await admin.from("change_proposal").select("status").eq("id", id).single();
    return data?.status;
  }

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    // Limpieza de lo que no ancla audit_event. Si algo falla no rompe la corrida:
    // los ids son únicos y la base de CI es efímera. Orden: propuestas, workspaces
    // (la cascada se lleva al último owner sin disparar su protección), membresías, usuarios.
    if (createdProposals.length) {
      await admin.from("change_proposal").delete().in("id", createdProposals);
    }
    if (createdWorkspaces.length) {
      await admin.from("workspace").delete().in("id", createdWorkspaces);
    }
    if (createdMemberships.length) {
      await admin.from("membership").delete().in("id", createdMemberships);
    }
    for (const id of createdUsers) {
      await admin.auth.admin.deleteUser(id);
    }
  });

  it("1. un usuario de un workspace no ve filas de otro workspace", async () => {
    const otherOwner = await newUser("otro-owner");
    const otherWs = randomUUID();
    const { error: wsErr } = await admin
      .from("workspace")
      .insert({ id: otherWs, name: "N4 otro workspace", created_by: otherOwner });
    expect(wsErr).toBeNull();
    createdWorkspaces.push(otherWs);
    const otherMember = await newMembership(otherWs, otherOwner, "owner");
    const otherProposal = await newProposal({ type: "content", proposedBy: otherMember, ws: otherWs });

    for (const sub of Object.values(USER)) {
      const db = asUser(sub);
      const ws = await db.from("workspace").select("id").eq("id", otherWs);
      expect(ws.error).toBeNull();
      expect(ws.data).toEqual([]);
      const mem = await db.from("membership").select("id").eq("workspace_id", otherWs);
      expect(mem.data).toEqual([]);
      const prop = await db.from("change_proposal").select("id").eq("id", otherProposal);
      expect(prop.data).toEqual([]);
      // Ni decidir: responde "no encontrada" sin revelar que existe.
      const rpc = await db.rpc("decide_change_proposal", { p_proposal: otherProposal, p_approve: true });
      expect(rpc.error?.code).toBe("P0002");
    }

    // Y al revés: el dueño del otro workspace no ve nada del seed.
    const other = asUser(otherOwner);
    const ws = await other.from("workspace").select("id");
    expect(ws.data?.map((r) => r.id)).toEqual([otherWs]);
    const props = await other.from("change_proposal").select("id").eq("workspace_id", WS);
    expect(props.data).toEqual([]);
    const audit = await other.from("audit_event").select("id").eq("workspace_id", WS);
    expect(audit.data).toEqual([]);
    expect(await proposalStatus(otherProposal)).toBe("pending");
  });

  it("2. employee ve membresías; contractor y viewer no", async () => {
    const emp = await asUser(USER.employee).from("membership").select("id").eq("workspace_id", WS);
    expect(emp.error).toBeNull();
    expect(emp.data?.length ?? 0).toBeGreaterThanOrEqual(4);

    for (const sub of [USER.contractor, USER.viewer]) {
      const res = await asUser(sub).from("membership").select("id").eq("workspace_id", WS);
      expect(res.error).toBeNull();
      expect(res.data).toEqual([]);
    }
  });

  it("3. contractor ve y propone solo en el proyecto asignado; el otro no existe para él", async () => {
    const assigned = await newProposal({ type: "content", proposedBy: MEMBER.employee });
    const other = await newProposal({
      type: "content",
      proposedBy: MEMBER.employee,
      resourceId: PROJECT_OTHER,
    });
    const db = asUser(USER.contractor);

    const visible = await db.from("change_proposal").select("id").in("id", [assigned, other]);
    expect(visible.error).toBeNull();
    expect(visible.data?.map((r) => r.id)).toEqual([assigned]);

    const otherProject = await db.from("change_proposal").select("id").eq("resource_id", PROJECT_OTHER);
    expect(otherProject.data).toEqual([]);

    const grants = await db.from("access_grant").select("membership_id, resource_id");
    expect(grants.data).toEqual([{ membership_id: MEMBER.contractor, resource_id: PROJECT_ASSIGNED }]);

    // Editar = proponer dentro de su alcance.
    const okId = randomUUID();
    createdProposals.push(okId);
    const ok = await db.from("change_proposal").insert({
      id: okId,
      workspace_id: WS,
      proposal_type: "content",
      resource_type: "project",
      resource_id: PROJECT_ASSIGNED,
      payload: { n4: "dentro" },
      proposed_by: MEMBER.contractor,
    });
    expect(ok.error).toBeNull();

    const denyId = randomUUID();
    createdProposals.push(denyId);
    const deny = await db.from("change_proposal").insert({
      id: denyId,
      workspace_id: WS,
      proposal_type: "content",
      resource_type: "project",
      resource_id: PROJECT_OTHER,
      payload: { n4: "fuera" },
      proposed_by: MEMBER.contractor,
    });
    expect(deny.error?.code).toBe("42501");
  });

  it("4. viewer lee su alcance y no puede insertar ni actualizar", async () => {
    const assigned = await newProposal({ type: "content", proposedBy: MEMBER.employee });
    const db = asUser(USER.viewer);

    const read = await db.from("change_proposal").select("id").eq("id", assigned);
    expect(read.data?.map((r) => r.id)).toEqual([assigned]);
    const otherProject = await db.from("change_proposal").select("id").eq("resource_id", PROJECT_OTHER);
    expect(otherProject.data).toEqual([]);

    const insId = randomUUID();
    createdProposals.push(insId);
    const ins = await db.from("change_proposal").insert({
      id: insId,
      workspace_id: WS,
      proposal_type: "content",
      resource_type: "project",
      resource_id: PROJECT_ASSIGNED,
      payload: { n4: "viewer" },
      proposed_by: MEMBER.viewer,
    });
    expect(ins.error?.code).toBe("42501");

    // Sin política UPDATE, PostgREST no devuelve error: actualiza 0 filas. Comprobamos que nada cambió.
    const upd = await db
      .from("change_proposal")
      .update({ payload: { n4: "hackeado" } })
      .eq("id", assigned)
      .select("id");
    expect(upd.data ?? []).toEqual([]);
    const after = await admin.from("change_proposal").select("payload").eq("id", assigned).single();
    expect(after.data?.payload).toEqual({ n4: true });

    const wsUpd = await db.from("workspace").update({ name: "N4 viewer" }).eq("id", WS).select("id");
    expect(wsUpd.data ?? []).toEqual([]);

    // Decidir (la única vía para cambiar una propuesta) sí devuelve error.
    const rpc = await db.rpc("decide_change_proposal", { p_proposal: assigned, p_approve: true });
    expect(rpc.error?.code).toBe("42501");
    expect(await proposalStatus(assigned)).toBe("pending");
  });

  it("5. employee sin delegación no aprueba; el dueño sí; con delegación vigente, solo ese tipo", async () => {
    const pricing = await newProposal({ type: "pricing", proposedBy: MEMBER.contractor });
    const content = await newProposal({ type: "content", proposedBy: MEMBER.contractor });
    const employee = asUser(USER.employee);

    // El seed delega solo 'content' al empleado: 'pricing' queda sin delegación.
    const denied = await employee.rpc("decide_change_proposal", { p_proposal: pricing, p_approve: true });
    expect(denied.error?.code).toBe("42501");
    expect(await proposalStatus(pricing)).toBe("pending");

    const delegated = await employee.rpc("decide_change_proposal", { p_proposal: content, p_approve: true });
    expect(delegated.error).toBeNull();
    expect(delegated.data).toBe("approved");

    const owner = await asUser(USER.owner).rpc("decide_change_proposal", { p_proposal: pricing, p_approve: false });
    expect(owner.error).toBeNull();
    expect(owner.data).toBe("rejected");

    // contractor y viewer nunca deciden.
    const another = await newProposal({ type: "content", proposedBy: MEMBER.employee });
    for (const sub of [USER.contractor, USER.viewer]) {
      const res = await asUser(sub).rpc("decide_change_proposal", { p_proposal: another, p_approve: true });
      expect(res.error?.code).toBe("42501");
    }
    expect(await proposalStatus(another)).toBe("pending");
  });

  it("5b. un employee sin ninguna delegación no aprueba ni siquiera 'content'", async () => {
    const userId = await newUser("employee-sin-delegacion");
    await newMembership(WS, userId, "employee");
    const content = await newProposal({ type: "content", proposedBy: MEMBER.contractor });
    const res = await asUser(userId).rpc("decide_change_proposal", { p_proposal: content, p_approve: true });
    expect(res.error?.code).toBe("42501");
    expect(await proposalStatus(content)).toBe("pending");
  });

  it("6. tras revocar la membresía no devuelve filas, ni a la persona ni a sus agentes", async () => {
    const userId = await newUser("revocado");
    const memberId = await newMembership(WS, userId, "employee");
    const agentId = await newAgentGrant(memberId, userId, ["read", "propose"]);
    const person = asUser(userId);
    const agent = asUser(userId, agentId);

    const before = await person.from("workspace").select("id").eq("id", WS);
    expect(before.data?.map((r) => r.id)).toEqual([WS]);
    const agentBefore = await agent.from("change_proposal").select("id").eq("workspace_id", WS).limit(1);
    expect(agentBefore.data?.length).toBe(1);

    // Revoca el dueño (persona) por RPC: N5c quitó UPDATE directo de membership.
    const revoke = await asUser(USER.owner).rpc("revoke_member", { p_membership: memberId });
    expect(revoke.error).toBeNull();

    for (const db of [person, agent]) {
      const checks = await Promise.all([
        db.from("workspace").select("id").limit(5),
        db.from("membership").select("id").limit(5),
        db.from("access_grant").select("id").limit(5),
        db.from("approval_delegation").select("id").limit(5),
        db.from("agent_grant").select("id").limit(5),
        db.from("change_proposal").select("id").limit(5),
        db.from("audit_event").select("id").limit(5),
      ]);
      for (const res of checks) {
        expect(res.data ?? []).toEqual([]);
      }
    }

    const grant = await admin.from("agent_grant").select("revoked_at").eq("id", agentId).single();
    expect(grant.data?.revoked_at).not.toBeNull();
  });

  it("7. un agente en nombre de un contractor no lee el recurso de otro contratista", async () => {
    const otherUser = await newUser("otro-contractor");
    const otherMember = await newMembership(WS, otherUser, "contractor");
    const { error } = await admin.from("access_grant").insert({
      workspace_id: WS,
      membership_id: otherMember,
      resource_type: "project",
      resource_id: PROJECT_OTHER,
      granted_by: USER.owner,
    });
    expect(error).toBeNull();
    const othersProposal = await newProposal({
      type: "content",
      proposedBy: otherMember,
      resourceId: PROJECT_OTHER,
    });
    const own = await newProposal({ type: "content", proposedBy: MEMBER.contractor });

    // Control: el otro contratista sí ve su recurso (la fila existe y es visible para quien debe).
    const control = await asUser(otherUser).from("change_proposal").select("id").eq("id", othersProposal);
    expect(control.data?.map((r) => r.id)).toEqual([othersProposal]);

    const agent = asUser(USER.contractor, AGENT.contractor);
    const res = await agent.from("change_proposal").select("id").in("id", [othersProposal, own]);
    expect(res.error).toBeNull();
    expect(res.data?.map((r) => r.id)).toEqual([own]);
    const grants = await agent.from("access_grant").select("membership_id");
    expect(grants.data?.length).toBeGreaterThan(0);
    expect(grants.data?.every((g) => g.membership_id === MEMBER.contractor)).toBe(true);
  });

  it("8. audit_event no se actualiza ni borra desde el cliente y registra persona/agente, miembro y concesión", async () => {
    const owner = asUser(USER.owner);
    const { data: rows } = await owner.from("audit_event").select("id, action").eq("workspace_id", WS).limit(1);
    expect(rows?.length).toBe(1);
    const target = rows![0];

    const upd = await owner.from("audit_event").update({ action: "n4.hack" }).eq("id", target.id);
    expect(upd.error).not.toBeNull();
    const del = await owner.from("audit_event").delete().eq("id", target.id);
    expect(del.error).not.toBeNull();
    const ins = await owner.from("audit_event").insert({
      workspace_id: WS,
      actor_type: "person",
      actor_user_id: USER.owner,
      membership_id: MEMBER.owner,
      action: "n4.fake",
    });
    expect(ins.error).not.toBeNull();
    const still = await admin.from("audit_event").select("action").eq("id", target.id).single();
    expect(still.data?.action).toBe(target.action);

    // Acción de persona: actor_user_id y membership_id, sin concesión.
    const byPerson = await newProposal({ type: "content", proposedBy: MEMBER.contractor });
    const p = await asUser(USER.employee).rpc("decide_change_proposal", { p_proposal: byPerson, p_approve: true });
    expect(p.error).toBeNull();
    const personEvt = await admin
      .from("audit_event")
      .select("actor_type, actor_user_id, membership_id, agent_grant_id, created_at")
      .eq("target_id", byPerson)
      .single();
    expect(personEvt.data).toMatchObject({
      actor_type: "person",
      actor_user_id: USER.employee,
      membership_id: MEMBER.employee,
      agent_grant_id: null,
    });
    expect(personEvt.data?.created_at).toBeTruthy();

    // Acción de agente: además la concesión.
    const approver = await newAgentGrant(MEMBER.employee, USER.employee, ["read", "approve"]);
    const byAgent = await newProposal({ type: "content", proposedBy: MEMBER.contractor });
    const a = await asUser(USER.employee, approver).rpc("decide_change_proposal", {
      p_proposal: byAgent,
      p_approve: false,
    });
    expect(a.error).toBeNull();
    const agentEvt = await admin
      .from("audit_event")
      .select("actor_type, actor_user_id, membership_id, agent_grant_id, created_at")
      .eq("target_id", byAgent)
      .single();
    expect(agentEvt.data).toMatchObject({
      actor_type: "agent",
      actor_user_id: USER.employee,
      membership_id: MEMBER.employee,
      agent_grant_id: approver,
    });
    expect(agentEvt.data?.created_at).toBeTruthy();
  });

  it("extra: el dueño aprueba una propuesta que él mismo propuso", async () => {
    const own = await newProposal({ type: "pricing", proposedBy: MEMBER.owner });
    const res = await asUser(USER.owner).rpc("decide_change_proposal", { p_proposal: own, p_approve: true });
    expect(res.error).toBeNull();
    expect(res.data).toBe("approved");

    // El empleado, aunque tenga delegación, no decide la suya.
    const empOwn = await newProposal({ type: "content", proposedBy: MEMBER.employee });
    const emp = await asUser(USER.employee).rpc("decide_change_proposal", { p_proposal: empOwn, p_approve: true });
    expect(emp.error?.code).toBe("42501");
    expect(await proposalStatus(empOwn)).toBe("pending");
  });

  it("extra: no se puede quitar al último owner", async () => {
    const owner = asUser(USER.owner);
    // N5c: authenticated ya no tiene UPDATE en membership → 42501 (antes P0001 del trigger).
    const demote = await owner.from("membership").update({ role: "employee" }).eq("id", MEMBER.owner).select("id");
    expect(demote.error?.code).toBe("42501");
    const revoke = await owner.from("membership").update({ status: "revoked" }).eq("id", MEMBER.owner).select("id");
    expect(revoke.error?.code).toBe("42501");
    // Tampoco con service role: lo protege el trigger, no solo la RLS.
    const sys = await admin.from("membership").delete().eq("id", MEMBER.owner);
    expect(sys.error?.code).toBe("P0001");

    const after = await admin.from("membership").select("role, status").eq("id", MEMBER.owner).single();
    expect(after.data).toEqual({ role: "owner", status: "active" });
  });

  it("extra: un agente sin scope 'approve' no decide", async () => {
    const content = await newProposal({ type: "content", proposedBy: MEMBER.contractor });
    // e2: agente del empleado (delegado en 'content') con scopes {read,propose}.
    const res = await asUser(USER.employee, AGENT.employee).rpc("decide_change_proposal", {
      p_proposal: content,
      p_approve: true,
    });
    expect(res.error?.code).toBe("42501");
    expect(await proposalStatus(content)).toBe("pending");
  });
});
