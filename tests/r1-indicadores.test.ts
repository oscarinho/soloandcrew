import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isoWeekStart, parseMetrics } from "@/lib/tasks/metrics";
import type { Database } from "@/lib/supabase/types";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};

const users = {
  owner: "00000000-0000-0000-0000-0000000000a1",
  employee: "00000000-0000-0000-0000-0000000000a2",
  viewer: "00000000-0000-0000-0000-0000000000a4",
  contractor: "00000000-0000-0000-0000-0000000000a5",
};

const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const db = (key: string, authorization?: string) =>
  createClient<Database>(env.url, key, {
    auth,
    global: authorization ? { headers: { Authorization: authorization } } : undefined,
  });

function asUser(sub: string, agentGrantId?: string) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600,
    ...(agentGrantId ? { agent_grant_id: agentGrantId } : {}),
  });
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return db(env.anonKey, `Bearer ${header}.${payload}.${signature}`);
}

describe.skipIf(!Object.values(env).every(Boolean))("R1 indicadores de tareas y RLS", () => {
  const workspace = randomUUID();
  const members = { owner: randomUUID(), employee: randomUUID(), viewer: randomUUID(), contractor: randomUUID() };
  const assignedCompany = randomUUID();
  const otherCompany = randomUUID();
  const agentGrant = randomUUID();
  const day = 86_400_000;
  let admin: ReturnType<typeof db>;

  beforeAll(async () => {
    admin = db(env.serviceKey);
    expect((await admin.from("workspace").insert({
      id: workspace, name: "R1 indicadores", created_by: users.owner,
    })).error).toBeNull();
    expect((await admin.from("membership").insert(
      (["owner", "employee", "viewer", "contractor"] as const).map((role) => ({
        id: members[role], workspace_id: workspace, user_id: users[role], role, status: "active",
      })),
    )).error).toBeNull();
    expect((await admin.from("company").insert([
      { id: assignedCompany, workspace_id: workspace, name: "R1 asignada", created_by: users.owner },
      { id: otherCompany, workspace_id: workspace, name: "R1 ajena", created_by: users.owner },
    ])).error).toBeNull();
    expect((await admin.from("access_grant").insert([members.viewer, members.contractor].map((id) => ({
      workspace_id: workspace, membership_id: id, resource_type: "client", resource_id: assignedCompany, granted_by: users.owner,
    })))).error).toBeNull();
    expect((await admin.from("agent_grant").insert({
      id: agentGrant, workspace_id: workspace, on_behalf_of: members.employee,
      name: "R1 agente lector", scopes: ["read"], created_by: users.owner,
    })).error).toBeNull();
  });

  afterAll(async () => {
    await admin.from("task").delete().eq("workspace_id", workspace);
    await admin.from("workspace").delete().eq("id", workspace);
  });

  async function metrics(user: string, weeks = 8) {
    const result = await asUser(user).rpc("task_metrics", { p_workspace: workspace, p_weeks: weeks });
    expect(result.error).toBeNull();
    const value = parseMetrics(result.data);
    expect(value).not.toBeNull();
    return value!;
  }

  async function createTask(
    fields: Partial<Database["public"]["Tables"]["task"]["Insert"]> = {},
    client = asUser(users.owner),
  ) {
    const result = await client.from("task").insert({ workspace_id: workspace, title: "R1 tarea", ...fields })
      .select("id, started_at, completed_at, created_at").single();
    expect(result.error).toBeNull();
    return result.data!;
  }

  async function setStatus(id: string, status: Database["public"]["Enums"]["task_status"]) {
    const result = await asUser(users.owner).from("task").update({ status }).eq("id", id)
      .select("started_at, completed_at").single();
    expect(result.error).toBeNull();
    return result.data!;
  }

  it("sella el inicio, lo borra en pendiente y conserva el nuevo inicio al completar", async () => {
    const empty = await metrics(users.owner, 1);
    expect(empty.cycle_days).toBeNull();
    expect(empty.wip).toEqual({ in_progress: 0, limit: 3 });
    expect(empty.throughput).toHaveLength(1);
    expect(empty.throughput[0].done).toBe(0);
    const task = await createTask();
    const started = await setStatus(task.id, "en_curso");
    expect(started.started_at).not.toBeNull();
    expect(started.completed_at).toBeNull();
    expect(await setStatus(task.id, "pendiente")).toEqual({ started_at: null, completed_at: null });
    const restarted = await setStatus(task.id, "en_curso");
    const completed = await setStatus(task.id, "hecho");
    expect(completed.started_at).toBe(restarted.started_at);
    expect(completed.completed_at).not.toBeNull();
    expect(Date.parse(completed.completed_at!)).toBeGreaterThanOrEqual(Date.parse(restarted.started_at!));
    await setStatus(task.id, "pendiente");
  });

  it("agrupa por lunes local, rellena semanas y mide el ciclo usando inicio o creación", async () => {
    const now = new Date();
    const profile = await asUser(users.owner).from("profile").select("timezone").eq("user_id", users.owner).single();
    expect(profile.error).toBeNull();
    const started = await createTask({
      status: "en_curso", started_at: new Date(+now - day).toISOString(),
      created_at: new Date(+now - 9 * day).toISOString(), value_tag: "vende",
    }, admin);
    const fallback = await createTask({
      created_at: new Date(+now - 3 * day).toISOString(), value_tag: "construye",
    }, admin);
    const completed = await setStatus(started.id, "hecho");
    const weekStart = isoWeekStart(new Date(completed.completed_at!), profile.data!.timezone);
    expect((await setStatus(fallback.id, "hecho")).started_at).toBeNull();

    const current = await metrics(users.owner);
    expect(current.throughput).toHaveLength(8);
    expect(current.throughput.at(-1)).toEqual({
      week_start: weekStart, done: 2,
    });
    expect(current.throughput.slice(0, -1).every((week) => week.done === 0)).toBe(true);
    expect(current.cycle_days).toEqual({ median: 2, p85: 2.7, n: 2 });
    expect(current.value_4w).toEqual({ vende: 1, construye: 1, mantiene: 0, sin_valor: 0 });
  });

  it("rechaza semanas fuera de rango", async () => {
    const owner = asUser(users.owner);
    for (const p_weeks of [0, 27]) {
      const { error } = await owner.rpc("task_metrics", { p_workspace: workspace, p_weeks });
      expect(error?.code).toBe("22023");
    }
  });

  it("cuenta solo lo visible por cliente y asignación", async () => {
    const visible = await createTask({ company_id: assignedCompany, value_tag: "vende" });
    const assigned = await createTask({ company_id: otherCompany, assignee_membership_id: members.contractor, value_tag: "mantiene" });
    const hidden = await createTask({ company_id: otherCompany, value_tag: "construye" });
    for (const task of [visible, assigned, hidden]) await setStatus(task.id, "hecho");

    expect((await metrics(users.contractor)).value_4w).toEqual({ vende: 1, construye: 0, mantiene: 1, sin_valor: 0 });
    expect((await metrics(users.viewer)).value_4w).toEqual({ vende: 1, construye: 0, mantiene: 0, sin_valor: 0 });
  });

  it("rechaza la función para anon", async () => {
    const { error } = await db(env.anonKey).rpc("task_metrics", { p_workspace: workspace });
    expect(error?.code).toBe("42501");
  });

  it("valida el límite y protege el perfil ajeno", async () => {
    const owner = asUser(users.owner);
    for (const wip_limit of [0, 21]) {
      const { error } = await owner.from("profile").update({ wip_limit }).eq("user_id", users.owner);
      expect(error?.code).toBe("23514");
    }
    const { data, error } = await owner.from("profile").update({ wip_limit: 2 })
      .eq("user_id", users.employee).select("user_id");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("cuenta WIP asignado o propio sin asignar y permite superar el límite", async () => {
    const owner = asUser(users.owner);
    const original = (await metrics(users.owner)).wip.limit;
    expect((await owner.from("profile").update({ wip_limit: 1 }).eq("user_id", users.owner)).error).toBeNull();
    try {
      await createTask({ status: "en_curso" });
      const assigned = await createTask({ assignee_membership_id: members.owner }, asUser(users.employee));
      await setStatus(assigned.id, "en_curso");
      await createTask({ status: "en_curso", assignee_membership_id: members.employee });
      expect((await metrics(users.owner)).wip).toEqual({ in_progress: 2, limit: 1 });
    } finally {
      expect((await owner.from("profile").update({ wip_limit: original }).eq("user_id", users.owner)).error).toBeNull();
    }
  });

  it("un agente lector no escribe value_tag ni started_at", async () => {
    const task = await createTask();
    const agent = asUser(users.employee, agentGrant);
    expect((await agent.from("task").select("id").eq("id", task.id)).data).toEqual([{ id: task.id }]);
    const changed = await agent.from("task").update({ value_tag: "vende", started_at: new Date().toISOString() })
      .eq("id", task.id).select("id");
    expect(changed.error).toBeNull();
    expect(changed.data).toEqual([]);
    expect((await agent.from("task").insert({
      workspace_id: workspace, title: "R1 agente", value_tag: "vende", started_at: new Date().toISOString(),
    })).error?.code).toBe("42501");
  });
});
