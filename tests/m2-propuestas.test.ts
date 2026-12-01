import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleMcpRequest } from "@/lib/mcp/server";
import type { Database } from "@/lib/supabase/types";

const url = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const jwtSecret = process.env.SUPABASE_TEST_JWT_SECRET ?? "";
const hasDb = Boolean(url && anonKey && serviceKey && jwtSecret);
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

// Workspace y concesiones aislados de las otras suites.
const workspaceId = randomUUID();
const ownerMembership = randomUUID();
const contractorMembership = randomUUID();
const assignedCompany = randomUUID();
const otherCompany = randomUUID();

type Db = SupabaseClient<Database>;

function signedClient(userId: string, agentGrantId?: string): Db {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: userId, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, agent_grant_id: agentGrantId,
  });
  const signature = createHmac("sha256", jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return createClient<Database>(url, anonKey, {
    auth,
    global: { headers: { Authorization: `Bearer ${header}.${payload}.${signature}` } },
  });
}

describe.skipIf(!hasDb)("M2 propuestas de tareas", () => {
  let admin: Db;
  let anon: Db;
  let owner: Db;
  let ownerId: string;
  let contractorId: string;

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({
      email: `m2-${randomUUID()}@example.test`, email_confirm: true,
    });
    expect(error).toBeNull();
    if (!data.user) throw new Error("No se creó el usuario de prueba");
    return data.user.id;
  }

  beforeAll(async () => {
    admin = createClient<Database>(url, serviceKey, { auth });
    anon = createClient<Database>(url, anonKey, { auth });
    [ownerId, contractorId] = await Promise.all([newUser(), newUser()]);
    owner = signedClient(ownerId);
    expect((await admin.from("workspace").insert({ id: workspaceId, name: "M2 pruebas", created_by: ownerId })).error)
      .toBeNull();
    expect((await admin.from("membership").insert([
      { id: ownerMembership, workspace_id: workspaceId, user_id: ownerId, role: "owner", status: "active" },
      { id: contractorMembership, workspace_id: workspaceId, user_id: contractorId, role: "contractor", status: "active" },
    ])).error).toBeNull();
    expect((await admin.from("company").insert([
      { id: assignedCompany, workspace_id: workspaceId, name: "Cliente asignado" },
      { id: otherCompany, workspace_id: workspaceId, name: "Cliente reservado" },
    ])).error).toBeNull();
    expect((await admin.from("access_grant").insert({
      workspace_id: workspaceId, membership_id: contractorMembership, resource_type: "client", resource_id: assignedCompany,
      granted_by: ownerId,
    })).error).toBeNull();
  });

  afterAll(async () => {
    // El workspace de prueba tiene auditoría inmutable; se limpia con db reset.
    await admin.from("agent_grant").update({ revoked_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId).is("revoked_at", null);
  });

  async function tokenFor(db: Db, canPropose?: boolean) {
    const name = `M2 ${randomUUID()}`;
    const { data, error } = await db.rpc("create_personal_token_v2", {
      p_workspace: workspaceId, p_name: name, p_can_propose: canPropose,
    });
    expect(error).toBeNull();
    if (!data) throw new Error("No se creó el token de prueba");
    const grant = await admin.from("agent_grant").select("id, scopes").eq("workspace_id", workspaceId).eq("name", name).single();
    expect(grant.error).toBeNull();
    expect(grant.data?.scopes).toEqual(canPropose ? ["read", "propose"] : ["read"]);
    return { token: data, grantId: grant.data!.id };
  }

  function propose(token: string, title: string, company = assignedCompany) {
    return anon.rpc("mcp_propose_task", {
      p_token: token, p_company: company, p_title: title, p_due_on: "2026-11-30", p_notes: "Notas de prueba",
    });
  }

  async function pendingTask(title: string) {
    const { token } = await tokenFor(owner, true);
    const { data, error } = await propose(token, title);
    expect(error).toBeNull();
    if (!data) throw new Error("No se creó la propuesta de prueba");
    return data;
  }

  async function tasks(title: string) {
    const { data, error } = await owner.from("task").select("id, title, company_id, due_on, notes, created_by")
      .eq("workspace_id", workspaceId).eq("title", title);
    expect(error).toBeNull();
    return data;
  }

  it("enfila y audita la propuesta; el token de solo lectura falla", async () => {
    const { token, grantId } = await tokenFor(owner, true);
    const title = "Preparar propuesta de presupuesto";
    const { data, error } = await propose(token, title);
    expect(error).toBeNull();
    if (!data) throw new Error("No se creó la propuesta de prueba");
    const proposal = await owner.from("change_proposal").select("*").eq("id", data).single();
    expect(proposal.error).toBeNull();
    expect(proposal.data).toMatchObject({
      status: "pending", resource_type: "client", resource_id: assignedCompany, proposal_type: "task.create",
      proposed_by: ownerMembership, proposed_via_agent_grant: grantId, applied_at: null, applied_ref: null,
      payload: { after: { company_id: assignedCompany, title, due_on: "2026-11-30", notes: "Notas de prueba" } },
    });
    const audit = await owner.from("audit_event").select("actor_type, agent_grant_id")
      .eq("workspace_id", workspaceId).eq("action", "change_proposal.create").eq("target_id", data).single();
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual({ actor_type: "agent", agent_grant_id: grantId });
    expect(await tasks(title)).toEqual([]);

    const readOnly = await tokenFor(owner);
    expect((await propose(readOnly.token, "Tarea sin permiso")).error?.code).toBe("42501");
    expect((await anon.rpc("mcp_list_companies", { p_token: readOnly.token })).error).toBeNull();
  });

  it("limita al contractor al cliente asignado y respeta los cambios de rol", async () => {
    const { token } = await tokenFor(signedClient(contractorId), true);
    const list = await anon.rpc("mcp_list_companies", { p_token: token });
    expect(list.error).toBeNull();
    expect(list.data).toEqual([{ id: assignedCompany, name: "Cliente asignado" }]);
    expect((await propose(token, "Cliente asignado")).error).toBeNull();
    expect((await propose(token, "Cliente sin acceso", otherCompany)).error?.code).toBe("42501");
    const changed = await owner.rpc("set_member_role", { p_membership: contractorMembership, p_role: "viewer" });
    expect(changed.error).toBeNull();
    expect((await propose(token, "Rol sin permiso")).error?.code).toBe("42501");
  });

  it("aplica una sola vez incluso con dos solicitudes concurrentes", async () => {
    const title = "Crear una sola tarea";
    const id = await pendingTask(title);
    expect((await owner.rpc("decide_change_proposal", { p_proposal: id, p_approve: true })).data).toBe("approved");
    const agent = await tokenFor(owner, true);
    expect((await signedClient(ownerId, agent.grantId).rpc("apply_change_proposal", { p_proposal: id })).error?.code)
      .toBe("42501");
    const [first, second] = await Promise.all([
      owner.rpc("apply_change_proposal", { p_proposal: id }),
      owner.rpc("apply_change_proposal", { p_proposal: id }),
    ]);
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(second.data).toBe(first.data);
    expect(await tasks(title)).toEqual([{
      id: first.data, title, company_id: assignedCompany, due_on: "2026-11-30", notes: "Notas de prueba", created_by: ownerId,
    }]);
    const applied = await owner.from("change_proposal").select("applied_at, applied_ref").eq("id", id).single();
    expect(applied.data?.applied_at).toBeTruthy();
    expect(applied.data?.applied_ref).toBe(first.data);
    const today = await anon.rpc("mcp_get_today", { p_token: agent.token, p_date: "2026-11-30" });
    expect(today.error).toBeNull();
    expect(today.data).toMatchObject({ tasks: expect.arrayContaining([expect.objectContaining({ id: first.data })]) });
  });

  it("no aplica una propuesta pendiente ni rechazada", async () => {
    const title = "Tarea que nunca se crea";
    const id = await pendingTask(title);
    expect((await owner.rpc("apply_change_proposal", { p_proposal: id })).error?.code).toBe("55000");
    expect((await owner.rpc("decide_change_proposal", { p_proposal: id, p_approve: false })).data).toBe("rejected");
    expect((await owner.rpc("apply_change_proposal", { p_proposal: id })).error?.code).toBe("55000");
    expect(await tasks(title)).toEqual([]);
  });

  it("rechaza por RPC y HTTP un token revocado", async () => {
    const { token, grantId } = await tokenFor(owner, true);
    const revoke = await owner.from("agent_grant").update({ revoked_at: new Date().toISOString() }).eq("id", grantId);
    expect(revoke.error).toBeNull();
    expect((await anon.rpc("mcp_list_companies", { p_token: token })).error?.code).toBe("28000");
    expect((await propose(token, "Tarea con token revocado")).error?.code).toBe("28000");
    const res = await handleMcpRequest(new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }), async (fn, args) => anon.rpc(fn, args as never));
    expect(res.status).toBe(401);
  });
});
