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

describe.skipIf(!hasDb)("Z1 · tableros y orden", () => {
  let admin: Db;
  const boards = new Set<string>();
  const grants = new Set<string>();
  const users = new Set<string>();
  const members = new Set<string>();
  const workspaces = new Set<string>();

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    if (grants.size) await admin.from("access_grant").delete().in("id", [...grants]);
    if (boards.size) await admin.from("board").delete().in("id", [...boards]);
    if (workspaces.size) await admin.from("workspace").delete().in("id", [...workspaces]);
    if (members.size) await admin.from("membership").delete().in("id", [...members]);
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  async function board(db = admin, workspaceId = WS) {
    const id = randomUUID();
    boards.add(id);
    expect((await db.from("board").insert({ id, workspace_id: workspaceId, name: "Tablero Z1" })).error).toBeNull();
    return id;
  }

  async function columns(id: string, db = admin) {
    const result = await db.from("board_list").select("id,name,position").eq("board_id", id).order("position");
    expect(result.error).toBeNull();
    return result.data!;
  }

  function makeCard(boardId: string, listId: string, position = 1000, workspaceId = WS) {
    return { id: randomUUID(), workspace_id: workspaceId, board_id: boardId, list_id: listId, position, title: "Tarjeta Z1" };
  }

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({ email: `z1-${randomUUID()}@example.test`, email_confirm: true });
    expect(error).toBeNull();
    users.add(data.user!.id);
    return data.user!.id;
  }

  async function member(userId: string, ws: string, role: "owner" | "contractor" | "viewer") {
    const id = randomUUID();
    expect((await admin.from("membership").insert({ id, user_id: userId, workspace_id: ws, status: "active", role })).error).toBeNull();
    if (ws === WS) members.add(id);
    return id;
  }

  async function assigned(role: "contractor" | "viewer", target: string) {
    const user = await newUser();
    const membership = await member(user, WS, role);
    const id = randomUUID();
    expect((await admin.from("access_grant").insert({
      id, workspace_id: WS, membership_id: membership, resource_type: "project", resource_id: target, granted_by: USER.owner,
    })).error).toBeNull();
    grants.add(id);
    return asUser(user);
  }

  async function expectNoWrites(db: Db, boardId: string, listId: string, cardId: string) {
    expect((await db.from("board").insert({ workspace_id: WS, name: "Denegado" })).error?.code).toBe("42501");
    expect((await db.from("board_list").insert({ workspace_id: WS, board_id: boardId, name: "Denegada", position: 4000 })).error?.code).toBe("42501");
    expect((await db.from("board_card").insert(makeCard(boardId, listId))).error?.code).toBe("42501");
    for (const result of await Promise.all([
      db.from("board").update({ name: "Denegado" }).eq("id", boardId).select("id"),
      db.from("board").delete().eq("id", boardId).select("id"),
      db.from("board_list").update({ name: "Denegada" }).eq("id", listId).select("id"),
      db.from("board_list").delete().eq("id", listId).select("id"),
      db.from("board_card").update({ title: "Denegada" }).eq("id", cardId).select("id"),
      db.from("board_card").delete().eq("id", cardId).select("id"),
    ])) {
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    expect((await db.rpc("board_place_card", { p_board: boardId, p_card: cardId, p_list: listId })).error?.code).toBe("42501");
    expect((await db.rpc("board_shift_list", { p_board: boardId, p_list: listId, p_direction: 1 })).error?.code).toBe("42501");
  }

  it.each(["owner", "employee"] as const)("%s crea, lee, edita y borra tableros, columnas y tarjetas", async (role) => {
    const db = asUser(USER[role]);
    const id = await board(db);
    const initial = await columns(id, db);
    expect(initial.map(({ name, position }) => [name, position])).toEqual([["Por hacer", 1000], ["En curso", 2000], ["Hecho", 3000]]);
    expect((await db.from("board").update({ name: "Renombrado" }).eq("id", id).select("name").single()).data?.name).toBe("Renombrado");

    const listId = randomUUID();
    expect((await db.from("board_list").insert({ id: listId, board_id: id, workspace_id: WS, name: "Revisión", position: 4000 })).error).toBeNull();
    expect((await db.from("board_list").update({ name: "Revisado" }).eq("id", listId).select("name").single()).data?.name).toBe("Revisado");
    expect((await db.rpc("board_shift_list", { p_board: id, p_list: listId, p_direction: -1 })).data).toBe(true);
    expect((await columns(id, db)).map((list) => list.name)).toEqual(["Por hacer", "En curso", "Revisado", "Hecho"]);

    const card = makeCard(id, listId);
    expect((await db.from("board_card").insert(card)).error).toBeNull();
    expect((await db.from("board_card").update({ title: "Editada", labels: ["revisión"], due_on: "2026-11-29" })
      .eq("id", card.id).select("title").single()).data?.title).toBe("Editada");
    expect((await db.from("board_card").delete().eq("id", card.id).select("id").single()).data?.id).toBe(card.id);
    expect((await db.from("board_list").delete().eq("id", listId).select("id").single()).data?.id).toBe(listId);
    expect((await db.from("board").delete().eq("id", id).select("id").single()).data?.id).toBe(id);
    expect(await columns(id, db)).toEqual([]);
  });

  it("contractor solo modifica tarjetas asignadas y reordena un hueco agotado", async () => {
    const id = await board();
    const other = await board();
    const [source, destination] = await columns(id);
    const [otherList] = await columns(other);
    const db = await assigned("contractor", id);
    expect((await db.from("board").select("id").in("id", [id, other])).data).toEqual([{ id }]);
    expect(await columns(other, db)).toEqual([]);

    const move = makeCard(id, source.id);
    const first = makeCard(id, destination.id, 1000);
    const anchor = makeCard(id, destination.id, 1000.0000001);
    expect((await db.from("board_card").insert([move, first, anchor])).error).toBeNull();
    expect((await db.from("board_card").insert(makeCard(other, otherList.id))).error?.code).toBe("42501");
    expect((await db.rpc("board_place_card", {
      p_board: id, p_card: move.id, p_list: destination.id, p_before: anchor.id,
    })).data).toBe(true);
    const order = await db.from("board_card").select("id,position").eq("list_id", destination.id).order("position");
    expect(order.data).toEqual([{ id: first.id, position: 1000 }, { id: move.id, position: 1500 }, { id: anchor.id, position: 2000 }]);
    expect((await db.rpc("board_place_card", { p_board: id, p_card: move.id, p_list: otherList.id })).data).toBe(false);

    const noBoard = await db.from("board").insert({ workspace_id: WS, name: "Denegado" });
    expect(noBoard.error?.code).toBe("42501");
    expect((await db.from("board_list").insert({ workspace_id: WS, board_id: id, name: "Denegada", position: 4000 })).error?.code).toBe("42501");
    expect((await db.from("board_card").delete().eq("id", move.id).select("id")).data).toEqual([]);
    expect((await db.from("board_card").update({ archived_at: new Date().toISOString() }).eq("id", move.id)
      .select("archived_at").single()).data?.archived_at).toBeTruthy();
  });

  it("viewer asignado y agente con scope read ven su alcance sin escribir", async () => {
    const id = await board();
    const other = await board();
    const [list] = await columns(id);
    const card = makeCard(id, list.id);
    expect((await admin.from("board_card").insert(card)).error).toBeNull();
    const viewer = await assigned("viewer", id);
    const agent = asUser(USER.employee, "00000000-0000-0000-0000-0000000000e2");
    expect((await viewer.from("board").select("id").in("id", [id, other])).data).toEqual([{ id }]);
    for (const db of [viewer, agent]) {
      expect((await db.from("board_list").select("id").eq("id", list.id)).data).toEqual([{ id: list.id }]);
      expect((await db.from("board_card").select("id").eq("id", card.id)).data).toEqual([{ id: card.id }]);
      await expectNoWrites(db, id, list.id, card.id);
    }
  });

  it("otro workspace no ve ninguna de las tres tablas", async () => {
    const user = await newUser();
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "Otro espacio Z1", created_by: user })).error).toBeNull();
    workspaces.add(ws);
    await member(user, ws, "owner");
    const target = await board();
    const [list] = await columns(target);
    const card = makeCard(target, list.id);
    expect((await admin.from("board_card").insert(card)).error).toBeNull();
    const foreign = asUser(user);
    expect((await foreign.from("board").select("id").eq("id", target)).data).toEqual([]);
    expect((await foreign.from("board_list").select("id").eq("id", list.id)).data).toEqual([]);
    expect((await foreign.from("board_card").select("id").eq("id", card.id)).data).toEqual([]);
  });

  it("la FK impide introducir tarjetas en una columna de otro tablero", async () => {
    const [id, other] = await Promise.all([board(), board()]);
    const [list] = await columns(other);
    expect((await asUser(USER.owner).from("board_card").insert(makeCard(id, list.id))).error?.code).toBe("23503");
  });

  it("crear y borrar un tablero registra ambos eventos", async () => {
    const owner = asUser(USER.owner);
    const id = await board(owner);
    expect((await owner.from("board").delete().eq("id", id)).error).toBeNull();
    const row = await admin.from("audit_event").select("action,actor_user_id,membership_id")
      .eq("target_id", id).eq("target_table", "board").order("id");
    expect(row.error).toBeNull();
    expect(row.data).toEqual(["board.create", "board.delete"].map((action) => ({
      action, actor_user_id: USER.owner, membership_id: MEMBER.owner,
    })));
  });
});
