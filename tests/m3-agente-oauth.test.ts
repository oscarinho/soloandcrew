import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.SUPABASE_TEST_URL ?? "";
const anonKey = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const jwtSecret = process.env.SUPABASE_TEST_JWT_SECRET ?? "";
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const hasDb = Boolean(url && anonKey && serviceKey && jwtSecret);
const tables = ["task", "contact", "content_piece"] as const;
const workspace = randomUUID();
const assigned = randomUUID();
const reserved = randomUUID();
const profiles = { local: randomUUID(), other: randomUUID() };

function asUser(sub: string, claims: Record<string, unknown> = {}): SupabaseClient {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const now = Math.floor(Date.now() / 1000);
  const payload = encode({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, ...claims });
  const signature = createHmac("sha256", jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return createClient(url, anonKey, { auth, global: { headers: { Authorization: `Bearer ${header}.${payload}.${signature}` } } });
}

const taskArgs = (title: string, company = assigned) => ({ p_company: company, p_title: title, p_due_on: null, p_notes: null });
const contentArgs = (title: string, company = assigned) => ({ p_title: title, p_channel: "linkedin", p_company: company });
const tablesInput = {
  task: { title: "Tarea visible" },
  contact: { full_name: "Contacto visible" },
  content_piece: { title: "Pieza visible" },
};

describe.skipIf(!hasDb)("M3 aislamiento OAuth en la API de datos", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  let owner: string;
  let contractor: string;
  let other: string;
  const otherWorkspace = randomUUID();

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({ email: `m3-${randomUUID()}@example.test`, email_confirm: true });
    if (error || !data.user) throw new Error("No se creó el usuario de prueba");
    return data.user.id;
  }

  beforeAll(async () => {
    admin = createClient(url, serviceKey, { auth });
    anon = createClient(url, anonKey, { auth });
    [owner, contractor, other] = await Promise.all([newUser(), newUser(), newUser()]);
    expect((await admin.from("workspace").insert([
      { id: workspace, name: "M3 pruebas", created_by: owner },
      { id: otherWorkspace, name: "M3 segundo espacio", created_by: owner },
    ])).error).toBeNull();
    const contractorMembership = randomUUID();
    expect((await admin.from("membership").insert([
      { id: randomUUID(), workspace_id: workspace, user_id: owner, role: "owner", status: "active" },
      { id: randomUUID(), workspace_id: workspace, user_id: other, role: "employee", status: "active" },
      { id: contractorMembership, workspace_id: workspace, user_id: contractor, role: "contractor", status: "active" },
      { id: randomUUID(), workspace_id: otherWorkspace, user_id: owner, role: "owner", status: "active" },
    ])).error).toBeNull();
    expect((await admin.from("company").insert([
      { id: assigned, workspace_id: workspace, name: "Cliente asignado" },
      { id: reserved, workspace_id: workspace, name: "Cliente reservado" },
    ])).error).toBeNull();
    expect((await admin.from("access_grant").insert({ workspace_id: workspace, membership_id: contractorMembership,
      resource_type: "client", resource_id: assigned, granted_by: owner })).error).toBeNull();
    expect((await admin.from("brand_profile").insert([
      { id: profiles.local, workspace_id: workspace, name: "Marca de prueba", slug: "marca-prueba" },
      { id: profiles.other, workspace_id: otherWorkspace, name: "Otra marca", slug: "otra-marca" },
    ])).error).toBeNull();
    for (const table of tables) {
      expect((await admin.from(table).insert([assigned, reserved].map((company) => ({
        ...tablesInput[table], workspace_id: workspace, company_id: company,
      })))).error).toBeNull();
    }
  });

  afterAll(async () => {
    // La auditoría es inmutable. El reset local limpia los espacios de prueba.
    await admin.from("agent_grant").update({ revoked_at: new Date().toISOString() })
      .in("workspace_id", [workspace, otherWorkspace]).is("revoked_at", null);
  });

  async function grant(user: string, opts: Record<string, boolean> = {}, clientId = randomUUID(), ws = workspace) {
    const { data: id, error } = await asUser(user).rpc("oauth_grant_create", {
      p_workspace: ws, p_client_id: clientId, p_client_name: "Cliente MCP de prueba", p_can_propose: false, ...opts,
    });
    expect(error).toBeNull();
    expect(id).toBeTruthy();
    return { id, clientId, client: asUser(user, { client_id: clientId }) };
  }

  async function cannotWrite(client: SupabaseClient) {
    for (const table of tables) {
      const { data: before, error } = await client.from(table).select("id").eq("workspace_id", workspace).eq("company_id", assigned);
      expect(error).toBeNull();
      expect(before?.length).toBeGreaterThan(0);
      expect((await client.from(table).insert({ ...tablesInput[table], workspace_id: workspace, company_id: assigned })).error?.code)
        .toBe("42501");
      const id = before![0].id;
      const update = await client.from(table).update(tablesInput[table]).eq("id", id).select("id");
      const deletion = await client.from(table).delete().eq("id", id).select("id");
      expect(update.data ?? []).toEqual([]);
      expect(deletion.data ?? []).toEqual([]);
      expect((await admin.from(table).select("id").eq("id", id).single()).data?.id).toBe(id);
    }
  }

  async function seesNothing(client: SupabaseClient) {
    for (const table of tables) {
      const result = await client.from(table).select("id");
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    expect((await client.rpc("mcp_session_get_context")).error?.code).toBe("28000");
    expect((await client.rpc("mcp_session_create_task", taskArgs("Bloqueada"))).error?.code).toBe("28000");
  }

  async function audited(id: string, grantId: string, user: string, target: string) {
    const audit = await admin.from("audit_event").select("actor_type, actor_user_id, agent_grant_id")
      .eq("target_table", target).eq("target_id", id).eq("action", `crm.${target}.insert`).single();
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual({ actor_type: "agent", actor_user_id: user, agent_grant_id: grantId });
  }

  // Piezas creadas por una concesión, según la auditoría (content_piece no guarda el grant).
  async function piecesOf(grantId: string) {
    const audit = await admin.from("audit_event").select("target_id")
      .eq("target_table", "content_piece").eq("action", "crm.content_piece.insert").eq("agent_grant_id", grantId);
    expect(audit.error).toBeNull();
    const ids = (audit.data ?? []).map((row) => row.target_id as string);
    const pieces = await admin.from("content_piece").select("id, status").in("id", ids);
    expect(pieces.error).toBeNull();
    return pieces.data ?? [];
  }

  it("trata como agente al JWT con client_id incluso sin concesión o con claim vacío", async () => {
    await seesNothing(asUser(owner, { client_id: randomUUID() }));
    await seesNothing(asUser(owner, { client_id: null }));
    const valid = await grant(owner);
    await seesNothing(asUser(owner, { client_id: randomUUID(), agent_grant_id: valid.id }));
  });

  it("lee en el alcance de la concesión y bloquea REST y RPC de escritura con solo read", async () => {
    const { client } = await grant(contractor);
    for (const table of tables) {
      const { data, error } = await client.from(table).select("company_id").eq("workspace_id", workspace);
      expect(error).toBeNull();
      expect(data?.length).toBeGreaterThan(0);
      expect(data?.every((row) => row.company_id === assigned)).toBe(true);
    }
    await cannotWrite(client);
    expect((await client.rpc("mcp_session_get_context")).data).toMatchObject({ can_propose: false, direct_scopes: [] });
    expect((await client.rpc("mcp_session_propose_task", taskArgs("Propuesta bloqueada"))).error?.code).toBe("42501");
    expect((await client.rpc("mcp_session_create_task", taskArgs("Tarea bloqueada"))).error?.code).toBe("42501");
    expect((await client.rpc("mcp_session_create_content_draft", contentArgs("Borrador bloqueado"))).error?.code).toBe("42501");
    expect((await client.rpc("mcp_session_capture_idea", contentArgs("Idea bloqueada"))).error?.code).toBe("42501");
  });

  it("propone sin crear tareas y bloquea la aprobación incluso si el grant contiene approve", async () => {
    const title = "Solo una propuesta";
    const { client, id } = await grant(owner, { p_can_propose: true });
    expect((await admin.from("agent_grant").select("scopes").eq("id", id).single()).data?.scopes).toEqual(["read", "propose"]);
    expect((await client.rpc("mcp_session_get_context")).data).toMatchObject({ can_propose: true, brand_voice: null, direct_scopes: [] });
    const proposal = await client.rpc("mcp_session_propose_task", taskArgs(title));
    expect(proposal.error).toBeNull();
    expect((await admin.from("change_proposal").select("status, proposed_via_agent_grant").eq("id", proposal.data).single()).data)
      .toEqual({ status: "pending", proposed_via_agent_grant: id });
    expect((await admin.from("agent_grant").update({ scopes: ["read", "propose", "approve"] }).eq("id", id)).error).toBeNull();
    expect((await client.rpc("decide_change_proposal", { p_proposal: proposal.data, p_approve: true })).error?.code).toBe("42501");
    expect((await admin.from("task").select("id").eq("workspace_id", workspace).eq("title", title)).data).toEqual([]);
    await cannotWrite(client);
  });

  it("crea y audita una tarea con el permiso directo, incluso para contractor en su alcance", async () => {
    const { client, id } = await grant(contractor, { p_create_task: true });
    expect((await client.rpc("mcp_session_create_task", taskArgs("Cliente fuera de alcance", reserved))).error?.code).toBe("42501");
    const task = await client.rpc("mcp_session_create_task", taskArgs("Tarea directa"));
    expect(task.error).toBeNull();
    expect((await admin.from("task").select("title, created_by, company_id, status").eq("id", task.data).single()).data)
      .toEqual({ title: "Tarea directa", created_by: contractor, company_id: assigned, status: "pendiente" });
    await audited(task.data, id, contractor, "task");
    await cannotWrite(client);
  });

  it("crea solo borradores, valida el perfil del espacio y bloquea la publicación y la aprobación", async () => {
    const { client, id } = await grant(owner, { p_create_draft: true });
    expect((await client.rpc("mcp_session_create_content_draft", { ...contentArgs("Otra marca"), p_brand_profile: profiles.other })).error?.code).toBe("42501");
    expect((await client.rpc("mcp_session_create_content_draft", { ...contentArgs("Cuerpo largo"), p_body: "a".repeat(3001) })).error?.code).toBe("22023");
    // La firma de mcp_session_create_content_draft no admite p_status: PostgREST no encuentra la función.
    for (const status of ["publicado", "aprobado", "revision"]) {
      const withStatus = await client.rpc("mcp_session_create_content_draft", { ...contentArgs(`Estado ${status}`), p_status: status });
      expect(withStatus.data).toBeNull();
      expect(withStatus.error?.code).toBe("PGRST202");
    }
    const draft = await client.rpc("mcp_session_create_content_draft", { ...contentArgs("Borrador directo"), p_brand_profile: profiles.local });
    expect(draft.error).toBeNull();
    expect((await admin.from("content_piece").select("status, created_by, brand_profile_id").eq("id", draft.data).single()).data)
      .toEqual({ status: "borrador", created_by: owner, brand_profile_id: profiles.local });
    await audited(draft.data, id, owner, "content_piece");
    expect((await client.rpc("approve_content_piece", { p_piece: draft.data })).error?.code).toBe("42501");
    expect((await client.from("content_piece").update({ status: "publicado" }).eq("id", draft.data).select("id")).data).toEqual([]);
    expect((await client.rpc("mcp_session_capture_idea", contentArgs("Idea no concedida"))).error?.code).toBe("42501");
    await cannotWrite(client);
    // Tras todos los intentos, la concesión solo dejó la pieza válida y en borrador.
    const created = await piecesOf(id);
    expect(created.filter((piece) => ["revision", "aprobado", "publicado"].includes(piece.status))).toEqual([]);
    expect(created).toEqual([{ id: draft.data, status: "borrador" }]);
  });

  it("captura solo ideas y mantiene las acciones directas para el token personal", async () => {
    const { client, id } = await grant(owner, { p_capture_idea: true });
    const idea = await client.rpc("mcp_session_capture_idea", contentArgs("Idea directa"));
    expect(idea.error).toBeNull();
    expect((await admin.from("content_piece").select("status").eq("id", idea.data).single()).data?.status).toBe("idea");
    expect(await piecesOf(id)).toEqual([{ id: idea.data, status: "idea" }]);
    await audited(idea.data, id, owner, "content_piece");
    expect((await client.rpc("mcp_session_create_content_draft", contentArgs("Borrador no concedido"))).error?.code).toBe("42501");

    const name = `M3 ${randomUUID()}`;
    const token = await asUser(owner).rpc("create_personal_token_v3", { p_workspace: workspace, p_name: name, p_capture_idea: true });
    expect(token.error).toBeNull();
    const personalGrant = await admin.from("agent_grant").select("id").eq("workspace_id", workspace).eq("name", name).single();
    const personal = await anon.rpc("mcp_capture_idea", { p_token: token.data, ...contentArgs("Idea de token personal") });
    expect(personal.error).toBeNull();
    await audited(personal.data, personalGrant.data!.id, owner, "content_piece");
  });

  it("corta el acceso al revocar o vencer y no reutiliza concesiones de otros usuarios o espacios", async () => {
    const first = await grant(owner, { p_create_task: true });
    await seesNothing(asUser(other, { client_id: first.clientId }));
    const second = await grant(owner, { p_create_task: true }, first.clientId, otherWorkspace);
    expect((await admin.from("agent_grant").select("revoked_at").eq("id", first.id).single()).data?.revoked_at).toBeTruthy();
    expect((await second.client.from("task").select("id").eq("workspace_id", workspace)).data).toEqual([]);
    expect((await asUser(owner).from("agent_grant").update({ revoked_at: new Date().toISOString() }).eq("id", second.id)).error).toBeNull();
    await seesNothing(second.client);
    const expired = await grant(owner, { p_create_task: true });
    expect((await admin.from("agent_grant").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).eq("id", expired.id)).error).toBeNull();
    await seesNothing(expired.client);
  });

  it("conserva la escritura humana y deniega las RPC de sesión a una persona o a anon", async () => {
    const human = asUser(owner);
    const task = await human.from("task").insert({ workspace_id: workspace, title: "Tarea humana", company_id: assigned }).select("id").single();
    expect(task.error).toBeNull();
    expect((await human.rpc("mcp_session_get_context")).error?.code).toBe("28000");
    for (const [name, args] of Object.entries({
      oauth_grant_create: { p_workspace: workspace, p_client_id: randomUUID(), p_client_name: "Otro", p_can_propose: false },
      mcp_session_get_context: {}, mcp_session_get_today: {}, mcp_session_list_follow_ups: {}, mcp_session_list_companies: {},
      mcp_session_propose_task: taskArgs("Anónima"), mcp_session_create_task: taskArgs("Anónima"),
      mcp_session_create_content_draft: contentArgs("Anónima"), mcp_session_capture_idea: contentArgs("Anónima"),
    })) expect((await anon.rpc(name, args)).error?.code).toBe("42501");
  });
});
