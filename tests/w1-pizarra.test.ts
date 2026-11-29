import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database, Json } from "@/lib/supabase/types";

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
} as const;
const MEMBER = { owner: "00000000-0000-0000-0000-0000000000c1" } as const;
// Agente del empleado, scope {read,propose}.
const AGENT_GRANT = "00000000-0000-0000-0000-0000000000e2";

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

function scene(label: string): NonNullable<Json> {
  return { elements: [{ id: label, type: "rectangle", version: 1 }], appState: { viewBackgroundColor: "#ffffff" }, files: {} };
}

describe.skipIf(!hasDb)("W1 · pizarra", () => {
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
    if (boards.size) await admin.from("whiteboard").delete().in("id", [...boards]);
    if (workspaces.size) await admin.from("workspace").delete().in("id", [...workspaces]);
    if (members.size) await admin.from("membership").delete().in("id", [...members]);
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  async function whiteboard(db = admin, workspaceId = WS) {
    const id = randomUUID();
    boards.add(id);
    expect((await db.from("whiteboard").insert({ id, workspace_id: workspaceId, title: "Pizarra W1" })).error).toBeNull();
    return id;
  }

  async function version(id: string) {
    const { data, error } = await admin.from("whiteboard").select("version").eq("id", id).single();
    expect(error).toBeNull();
    return data!.version;
  }

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({ email: `w1-${randomUUID()}@example.test`, email_confirm: true });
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

  async function expectNoWrites(db: Db, id: string) {
    expect((await db.from("whiteboard").insert({ workspace_id: WS, title: "Denegada" })).error?.code).toBe("42501");
    for (const result of await Promise.all([
      db.from("whiteboard").update({ title: "Denegada" }).eq("id", id).select("id"),
      db.from("whiteboard").update({ scene: scene("denegada") }).eq("id", id).select("id"),
      db.from("whiteboard").delete().eq("id", id).select("id"),
    ])) {
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    const before = await version(id);
    expect((await db.rpc("save_whiteboard", { p_id: id, p_expected_version: before, p_scene: scene("x") })).error?.code).toBe("42501");
    expect(await version(id)).toBe(before);
  }

  it.each(["owner", "employee"] as const)("%s crea, lee, edita y borra; la versión sube con cada escena", async (role) => {
    const db = asUser(USER[role]);
    const id = await whiteboard(db);
    const created = await db.from("whiteboard").select("title, scene, version, created_by").eq("id", id).single();
    expect(created.data).toEqual({
      title: "Pizarra W1", scene: { elements: [], appState: {}, files: {} }, version: 1, created_by: USER[role],
    });

    expect((await db.from("whiteboard").update({ title: "Renombrada" }).eq("id", id).select("title, version").single()).data)
      .toEqual({ title: "Renombrada", version: 1 });
    expect((await db.from("whiteboard").update({ scene: scene("a") }).eq("id", id).select("version").single()).data?.version).toBe(2);
    // La versión no se puede fijar desde el cliente.
    expect((await db.from("whiteboard").update({ version: 99 }).eq("id", id).select("version").single()).data?.version).toBe(2);

    const saved = await db.rpc("save_whiteboard", { p_id: id, p_expected_version: 2, p_scene: scene("b") });
    expect(saved.error).toBeNull();
    expect(saved.data).toBe(3);
    const row = await db.from("whiteboard").select("scene, updated_by").eq("id", id).single();
    expect(row.data).toEqual({ scene: scene("b"), updated_by: USER[role] });

    expect((await db.from("whiteboard").delete().eq("id", id).select("id").single()).data?.id).toBe(id);
    expect((await db.from("whiteboard").select("id").eq("id", id)).data).toEqual([]);
  });

  it("save_whiteboard con versión vieja lanza version_conflict y no sobrescribe", async () => {
    const owner = asUser(USER.owner);
    const id = await whiteboard(owner);
    expect((await owner.rpc("save_whiteboard", { p_id: id, p_expected_version: 1, p_scene: scene("primera") })).data).toBe(2);
    const stale = await owner.rpc("save_whiteboard", { p_id: id, p_expected_version: 1, p_scene: scene("segunda") });
    expect(stale.error?.code).toBe("40001");
    expect(stale.error?.message).toBe("version_conflict");
    const row = await admin.from("whiteboard").select("scene, version").eq("id", id).single();
    expect(row.data).toEqual({ scene: scene("primera"), version: 2 });
  });

  it("contractor edita solo la pizarra asignada y no crea ni borra", async () => {
    const id = await whiteboard();
    const other = await whiteboard();
    const db = await assigned("contractor", id);
    expect((await db.from("whiteboard").select("id").in("id", [id, other])).data).toEqual([{ id }]);

    expect((await db.rpc("save_whiteboard", { p_id: id, p_expected_version: 1, p_scene: scene("c") })).data).toBe(2);
    expect((await db.from("whiteboard").update({ title: "Del freelancer" }).eq("id", id).select("title").single()).data?.title)
      .toBe("Del freelancer");

    expect((await db.rpc("save_whiteboard", { p_id: other, p_expected_version: 1, p_scene: scene("c") })).error?.code).toBe("42501");
    expect((await db.from("whiteboard").update({ title: "No" }).eq("id", other).select("id")).data).toEqual([]);
    expect((await db.from("whiteboard").insert({ workspace_id: WS, title: "Denegada" })).error?.code).toBe("42501");
    expect((await db.from("whiteboard").delete().eq("id", id).select("id")).data).toEqual([]);
    expect(await version(other)).toBe(1);
  });

  it("viewer asignado y agente con scope read leen su alcance sin escribir", async () => {
    const id = await whiteboard();
    const other = await whiteboard();
    const viewer = await assigned("viewer", id);
    const agent = asUser(USER.employee, AGENT_GRANT);
    expect((await viewer.from("whiteboard").select("id").in("id", [id, other])).data).toEqual([{ id }]);
    const seen = await agent.from("whiteboard").select("id").in("id", [id, other]);
    expect(seen.data?.map((row) => row.id).sort()).toEqual([id, other].sort());
    for (const db of [viewer, agent]) await expectNoWrites(db, id);
  });

  it("otro workspace ve 0 filas y no puede guardar", async () => {
    const user = await newUser();
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "Otro espacio W1", created_by: user })).error).toBeNull();
    workspaces.add(ws);
    await member(user, ws, "owner");
    const target = await whiteboard();
    const foreign = asUser(user);
    expect((await foreign.from("whiteboard").select("id").eq("id", target)).data).toEqual([]);
    expect((await foreign.from("whiteboard").select("id").eq("workspace_id", WS)).data).toEqual([]);
    expect((await foreign.rpc("save_whiteboard", { p_id: target, p_expected_version: 1, p_scene: scene("f") })).error?.code).toBe("42501");
    // Tampoco puede mover una pizarra propia al espacio ajeno.
    const own = await whiteboard(foreign, ws);
    expect((await foreign.from("whiteboard").update({ workspace_id: WS }).eq("id", own)).error).not.toBeNull();
  });

  it("una escena sin elements o de más de 5 MB no pasa el check", async () => {
    const owner = asUser(USER.owner);
    const id = await whiteboard(owner);
    for (const bad of [{ appState: {}, files: {} }, { elements: {}, appState: {}, files: {} }, { elements: [], appState: [], files: {} }, [], "texto"]) {
      expect((await owner.from("whiteboard").insert({ workspace_id: WS, title: "Mala", scene: bad as NonNullable<Json> })).error?.code).toBe("23514");
      expect((await owner.from("whiteboard").update({ scene: bad as NonNullable<Json> }).eq("id", id)).error?.code).toBe("23514");
    }
    const huge = { elements: [{ id: "x", text: "a".repeat(5 * 1024 * 1024 + 1024) }], appState: {}, files: {} };
    expect((await owner.rpc("save_whiteboard", { p_id: id, p_expected_version: 1, p_scene: huge })).error?.code).toBe("23514");
    expect(await version(id)).toBe(1);
  });

  it("crear y borrar una pizarra deja ambos eventos de auditoría", async () => {
    const owner = asUser(USER.owner);
    const id = await whiteboard(owner);
    expect((await owner.from("whiteboard").delete().eq("id", id)).error).toBeNull();
    const rows = await admin.from("audit_event").select("action,actor_user_id,membership_id")
      .eq("target_id", id).eq("target_table", "whiteboard").order("id");
    expect(rows.error).toBeNull();
    expect(rows.data).toEqual(["whiteboard.create", "whiteboard.delete"].map((action) => ({
      action, actor_user_id: USER.owner, membership_id: MEMBER.owner,
    })));
  });
});
