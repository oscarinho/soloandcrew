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
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

// Usuarios fijos del seed. Los workspaces, membresías y filas se crean para esta suite.
const OWNER = "00000000-0000-0000-0000-0000000000a1";
const VIEWER = "00000000-0000-0000-0000-0000000000a4";
const CONTRACTOR = "00000000-0000-0000-0000-0000000000a3";
type Db = SupabaseClient<Database>;
type InsertCard = Database["public"]["Tables"]["board_card"]["Insert"];

function asUser(sub: string, agentGrantId?: string): Db {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600,
    ...(agentGrantId ? { agent_grant_id: agentGrantId } : {}),
  });
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return createClient<Database>(env.url, env.anonKey, {
    auth,
    global: { headers: { Authorization: `Bearer ${header}.${payload}.${signature}` } },
  });
}

describe.skipIf(!hasDb)("Z2 · enlaces entre tarjetas y tareas", () => {
  let admin: Db;
  let owner: Db;
  let board: string;
  let list: string;
  const workspace = randomUUID();
  const otherWorkspace = randomUUID();
  const ownerMember = randomUUID();
  const agentGrant = randomUUID();

  beforeAll(async () => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth });
    owner = asUser(OWNER);
    const viewerMember = randomUUID();
    const contractorMember = randomUUID();
    expect((await admin.from("workspace").insert([workspace, otherWorkspace].map((id) => ({
      id, name: "Espacio Z2", created_by: OWNER,
    })))).error).toBeNull();
    expect((await admin.from("membership").insert([
      { id: ownerMember, user_id: OWNER, workspace_id: workspace, role: "owner", status: "active" },
      { id: randomUUID(), user_id: OWNER, workspace_id: otherWorkspace, role: "owner", status: "active" },
      { id: viewerMember, user_id: VIEWER, workspace_id: workspace, role: "viewer", status: "active" },
      { id: contractorMember, user_id: CONTRACTOR, workspace_id: workspace, role: "contractor", status: "active" },
    ])).error).toBeNull();

    board = randomUUID();
    expect((await owner.from("board").insert({ id: board, workspace_id: workspace, name: "Tablero Z2" })).error).toBeNull();
    const columns = await owner.from("board_list").select("id").eq("board_id", board).eq("position", 1000).single();
    expect(columns.error).toBeNull();
    list = columns.data!.id;

    expect((await admin.from("access_grant").insert([viewerMember, contractorMember].map((membership_id) => ({
      workspace_id: workspace, membership_id, resource_type: "project" as const, resource_id: board, granted_by: OWNER,
    })))).error).toBeNull();
    expect((await admin.from("agent_grant").insert({
      id: agentGrant, workspace_id: workspace, on_behalf_of: ownerMember, created_by: OWNER, name: "Agente Z2", scopes: ["read"],
    })).error).toBeNull();
  });

  afterAll(async () => {
    expect((await admin.from("workspace").delete().in("id", [workspace, otherWorkspace])).error).toBeNull();
  });

  async function makeCard(fields: Partial<InsertCard> = {}) {
    const id = randomUUID();
    expect((await owner.from("board_card").insert({
      id, workspace_id: workspace, board_id: board, list_id: list, title: "Tarjeta Z2", position: 1000, ...fields,
    })).error).toBeNull();
    return id;
  }

  async function makeTask(workspaceId = workspace) {
    const id = randomUUID();
    expect((await owner.from("task").insert({ id, title: "Tarea Z2", workspace_id: workspaceId })).error).toBeNull();
    return id;
  }

  async function cardLink(id: string) {
    const result = await owner.from("board_card").select("task_id, workspace_id").eq("id", id).single();
    expect(result.error).toBeNull();
    return result.data;
  }

  it("crea una sola tarea con los datos de la tarjeta aunque se solicite dos veces", async () => {
    const args = { p_card: await makeCard({ due_on: "2026-11-30", description: "a".repeat(2001) }) };
    const [created, retried] = await Promise.all([
      owner.rpc("board_card_create_task", args), owner.rpc("board_card_create_task", args),
    ]);
    expect(created.error).toBeNull();
    expect(retried.error).toBeNull();
    expect(created.data).toBeTruthy();
    expect(retried.data).toBe(created.data);
    expect((await cardLink(args.p_card))?.task_id).toBe(created.data);

    const task = await owner.from("task").select("title, due_on, notes, status")
      .eq("id", created.data!).single();
    expect(task.error).toBeNull();
    expect(task.data).toEqual({ title: "Tarjeta Z2", due_on: "2026-11-30", notes: "a".repeat(2000), status: "pendiente" });
    const completed = await owner.from("task").update({ status: "hecho", due_on: null })
      .eq("id", created.data!).select("status, due_on").single();
    expect(completed.error).toBeNull();
    expect(completed.data).toEqual({ status: "hecho", due_on: null });
    const originalCard = await owner.from("board_card").select("due_on").eq("id", args.p_card).single();
    expect(originalCard.data).toEqual({ due_on: "2026-11-30" });

    const audit = await admin.from("audit_event").select("action, actor_user_id, membership_id, metadata")
      .eq("target_table", "board_card").eq("target_id", args.p_card);
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual([{
      action: "board_card.task_link", actor_user_id: OWNER, membership_id: ownerMember, metadata: { task_id: created.data },
    }]);
  });

  it("impide que dos tarjetas enlacen la misma tarea y permite volver a enlazar tras quitarla", async () => {
    const [first, second, task] = await Promise.all([makeCard(), makeCard(), makeTask()]);
    expect((await owner.rpc("board_card_link_task", { p_card: first, p_task: task })).error).toBeNull();
    expect((await owner.rpc("board_card_link_task", { p_card: second, p_task: task })).error?.code).toBe("23505");
    expect((await cardLink(second))?.task_id).toBeNull();

    const available = await owner.from("task").select("id, board_card()")
      .eq("id", task).is("board_card", null);
    expect(available.error).toBeNull();
    expect(available.data).toEqual([]);

    expect((await owner.rpc("board_card_unlink_task", { p_card: first })).error).toBeNull();
    expect((await cardLink(first))?.task_id).toBeNull();
    expect((await owner.from("task").select("id").eq("id", task).single()).data?.id).toBe(task);
    expect((await owner.rpc("board_card_link_task", { p_card: second, p_task: task })).error).toBeNull();
    expect((await cardLink(second))?.task_id).toBe(task);
  });

  it("impide enlazar a otro workspace tanto en la RPC como en la FK compuesta", async () => {
    const [card, task] = await Promise.all([makeCard(), makeTask(otherWorkspace)]);
    expect((await owner.from("task").select("id").eq("id", task).single()).data?.id).toBe(task);
    expect((await owner.rpc("board_card_link_task", { p_card: card, p_task: task })).error?.code).toBe("42501");
    expect((await owner.from("board_card").update({ task_id: task }).eq("id", card)).error?.code).toBe("23503");
    expect((await cardLink(card))?.task_id).toBeNull();
  });

  it("al borrar la tarea conserva la tarjeta y su workspace", async () => {
    const [card, task] = await Promise.all([makeCard(), makeTask()]);
    expect((await owner.rpc("board_card_link_task", { p_card: card, p_task: task })).error).toBeNull();
    expect((await owner.from("task").delete().eq("id", task)).error).toBeNull();
    expect(await cardLink(card)).toEqual({ task_id: null, workspace_id: workspace });
  });

  it("viewer y agente ven la tarjeta y no pueden crear, enlazar ni quitar el enlace", async () => {
    const [card, linkedCard, task, linkedTask] = await Promise.all([makeCard(), makeCard(), makeTask(), makeTask()]);
    expect((await owner.rpc("board_card_link_task", { p_card: linkedCard, p_task: linkedTask })).error).toBeNull();

    const viewer = asUser(VIEWER);
    const hidden = await viewer.from("task").select("status, due_on").eq("id", linkedTask);
    expect(hidden.error).toBeNull();
    expect(hidden.data).toEqual([]);

    for (const reader of [viewer, asUser(OWNER, agentGrant)]) {
      expect((await reader.from("board_card").select("task_id").eq("id", linkedCard).single()).data).toEqual({ task_id: linkedTask });
      expect((await reader.rpc("board_card_create_task", { p_card: card })).error?.code).toBe("42501");
      expect((await reader.rpc("board_card_create_task", { p_card: linkedCard })).error?.code).toBe("42501");
      expect((await reader.rpc("board_card_link_task", { p_card: card, p_task: task })).error?.code).toBe("42501");
      expect((await reader.rpc("board_card_unlink_task", { p_card: linkedCard })).error?.code).toBe("42501");
    }
    expect((await cardLink(card))?.task_id).toBeNull();
    expect((await cardLink(linkedCard))?.task_id).toBe(linkedTask);
  });

  it("respeta RLS de task cuando un contractor con permiso sobre la tarjeta intenta crear", async () => {
    const card = await makeCard();
    const contractor = asUser(CONTRACTOR);
    const edited = await contractor.from("board_card").update({ title: "Editada" }).eq("id", card).select("id").single();
    expect(edited.error).toBeNull();
    expect((await contractor.rpc("board_card_create_task", { p_card: card })).error?.code).toBe("42501");
    expect((await cardLink(card))?.task_id).toBeNull();
  });
});
