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
type Doc = NonNullable<Json>;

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

function doc(label: string): Doc {
  return {
    version: 1, width: 1080, height: 1080, background: "#ffffff",
    layers: [{ id: label, type: "shape", shape: "rect", x: 0, y: 0, width: 100, height: 100, rotation: 0, fill: "#000000", stroke: "#000000", strokeWidth: 0 }],
  };
}
const empty: Doc = { version: 1, width: 1080, height: 1080, background: "#ffffff", layers: [] };

describe.skipIf(!hasDb)("E2 · editor de diseño", () => {
  let admin: Db;
  const designs = new Set<string>();
  const templates = new Set<string>();
  const grants = new Set<string>();
  const users = new Set<string>();
  const members = new Set<string>();
  const workspaces = new Set<string>();

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    if (grants.size) await admin.from("access_grant").delete().in("id", [...grants]);
    if (designs.size) await admin.from("design").delete().in("id", [...designs]);
    if (templates.size) await admin.from("design_template").delete().in("id", [...templates]);
    if (workspaces.size) await admin.from("workspace").delete().in("id", [...workspaces]);
    if (members.size) await admin.from("membership").delete().in("id", [...members]);
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  async function design(db = admin, workspaceId = WS) {
    const id = randomUUID();
    designs.add(id);
    expect((await db.from("design").insert({
      id, workspace_id: workspaceId, title: "Diseño E2", preset: "linkedin_post", width: 1080, height: 1080, document: empty,
    })).error).toBeNull();
    return id;
  }

  async function template(db = admin, workspaceId = WS) {
    const id = randomUUID();
    templates.add(id);
    expect((await db.from("design_template").insert({
      id, workspace_id: workspaceId, name: "Plantilla E2", preset: "story", width: 1080, height: 1920, document: doc("p"),
    })).error).toBeNull();
    return id;
  }

  async function version(id: string) {
    const { data, error } = await admin.from("design").select("version").eq("id", id).single();
    expect(error).toBeNull();
    return data!.version;
  }

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({ email: `e2-${randomUUID()}@example.test`, email_confirm: true });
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

  const newDesign = { workspace_id: WS, title: "Denegado", preset: "custom", width: 10, height: 10, document: empty };
  const newTemplate = { workspace_id: WS, name: "Denegada", preset: "custom", width: 10, height: 10, document: empty };

  async function expectNoTemplates(db: Db, templateId: string) {
    expect((await db.from("design_template").select("id").eq("id", templateId)).data).toEqual([]);
    expect((await db.from("design_template").insert(newTemplate)).error?.code).toBe("42501");
    expect((await db.from("design_template").update({ name: "No" }).eq("id", templateId).select("id")).data).toEqual([]);
    expect((await db.from("design_template").delete().eq("id", templateId).select("id")).data).toEqual([]);
  }

  async function expectNoWrites(db: Db, id: string) {
    expect((await db.from("design").insert(newDesign)).error?.code).toBe("42501");
    for (const result of await Promise.all([
      db.from("design").update({ title: "Denegado" }).eq("id", id).select("id"),
      db.from("design").update({ document: doc("denegado") }).eq("id", id).select("id"),
      db.from("design").delete().eq("id", id).select("id"),
    ])) {
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    const before = await version(id);
    expect((await db.rpc("save_design", { p_id: id, p_expected_version: before, p_title: "X", p_document: doc("x") })).error?.code)
      .toBe("42501");
    expect(await version(id)).toBe(before);
  }

  it.each(["owner", "employee"] as const)("%s: CRUD de diseño y plantilla; la versión sube con el documento", async (role) => {
    const db = asUser(USER[role]);
    const id = await design(db);
    const created = await db.from("design").select("title, document, version, created_by").eq("id", id).single();
    expect(created.data).toEqual({ title: "Diseño E2", document: empty, version: 1, created_by: USER[role] });

    expect((await db.from("design").update({ title: "Renombrado" }).eq("id", id).select("title, version").single()).data)
      .toEqual({ title: "Renombrado", version: 1 });
    expect((await db.from("design").update({ document: doc("a") }).eq("id", id).select("version").single()).data?.version).toBe(2);
    expect((await db.from("design").update({ version: 99 }).eq("id", id).select("version").single()).data?.version).toBe(2);

    const saved = await db.rpc("save_design", { p_id: id, p_expected_version: 2, p_title: "Guardado", p_document: doc("b") });
    expect(saved.error).toBeNull();
    expect(saved.data).toBe(3);
    expect((await db.from("design").select("title, document, updated_by").eq("id", id).single()).data)
      .toEqual({ title: "Guardado", document: doc("b"), updated_by: USER[role] });
    expect((await db.from("design").delete().eq("id", id).select("id").single()).data?.id).toBe(id);
    expect((await db.from("design").select("id").eq("id", id)).data).toEqual([]);

    const tpl = await template(db);
    expect((await db.from("design_template").select("name, document, created_by").eq("id", tpl).single()).data)
      .toEqual({ name: "Plantilla E2", document: doc("p"), created_by: USER[role] });
    expect((await db.from("design_template").update({ name: "Otra" }).eq("id", tpl).select("name").single()).data?.name).toBe("Otra");
    expect((await db.from("design_template").delete().eq("id", tpl).select("id").single()).data?.id).toBe(tpl);
  });

  it("save_design con versión vieja lanza version_conflict y no sobrescribe", async () => {
    const owner = asUser(USER.owner);
    const id = await design(owner);
    expect((await owner.rpc("save_design", { p_id: id, p_expected_version: 1, p_title: "Uno", p_document: doc("primera") })).data).toBe(2);
    const stale = await owner.rpc("save_design", { p_id: id, p_expected_version: 1, p_title: "Dos", p_document: doc("segunda") });
    expect(stale.error?.code).toBe("40001");
    expect(stale.error?.message).toBe("version_conflict");
    expect((await admin.from("design").select("title, document, version").eq("id", id).single()).data)
      .toEqual({ title: "Uno", document: doc("primera"), version: 2 });
  });

  it("contractor edita solo el diseño asignado, no crea ni borra y no ve plantillas", async () => {
    const id = await design();
    const other = await design();
    const tpl = await template();
    const db = await assigned("contractor", id);
    expect((await db.from("design").select("id").in("id", [id, other])).data).toEqual([{ id }]);

    expect((await db.rpc("save_design", { p_id: id, p_expected_version: 1, p_title: "Del freelancer", p_document: doc("c") })).data).toBe(2);
    expect((await db.from("design").update({ title: "Otra vez" }).eq("id", id).select("title").single()).data?.title).toBe("Otra vez");

    expect((await db.rpc("save_design", { p_id: other, p_expected_version: 1, p_title: "No", p_document: doc("c") })).error?.code).toBe("42501");
    expect((await db.from("design").update({ title: "No" }).eq("id", other).select("id")).data).toEqual([]);
    expect((await db.from("design").insert(newDesign)).error?.code).toBe("42501");
    expect((await db.from("design").delete().eq("id", id).select("id")).data).toEqual([]);
    expect(await version(other)).toBe(1);
    await expectNoTemplates(db, tpl);
  });

  it("viewer asignado lee su alcance y no escribe", async () => {
    const id = await design();
    const other = await design();
    const tpl = await template();
    const viewer = await assigned("viewer", id);
    expect((await viewer.from("design").select("id").in("id", [id, other])).data).toEqual([{ id }]);
    await expectNoWrites(viewer, id);
    await expectNoTemplates(viewer, tpl);
  });

  it("otro workspace ve 0 filas y no puede guardar", async () => {
    const user = await newUser();
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "Otro espacio E2", created_by: user })).error).toBeNull();
    workspaces.add(ws);
    await member(user, ws, "owner");
    const target = await design();
    const tpl = await template();
    const foreign = asUser(user);
    expect((await foreign.from("design").select("id").eq("workspace_id", WS)).data).toEqual([]);
    expect((await foreign.from("design_template").select("id").eq("id", tpl)).data).toEqual([]);
    expect((await foreign.rpc("save_design", { p_id: target, p_expected_version: 1, p_title: "F", p_document: doc("f") })).error?.code)
      .toBe("42501");
    const own = await design(foreign, ws);
    expect((await foreign.from("design").update({ workspace_id: WS }).eq("id", own)).error).not.toBeNull();
  });

  it("agente con scope read lee diseños, no escribe y no ve plantillas", async () => {
    const id = await design();
    const tpl = await template();
    const agent = asUser(USER.employee, AGENT_GRANT);
    expect((await agent.from("design").select("id").eq("id", id)).data).toEqual([{ id }]);
    await expectNoWrites(agent, id);
    await expectNoTemplates(agent, tpl);
  });

  it("un documento sin layers o de más de 5 MB no pasa el check", async () => {
    const owner = asUser(USER.owner);
    const id = await design(owner);
    const bad: Doc[] = [
      { version: 1, width: 10, height: 10 }, { version: 1, width: 10, height: 10, layers: {} },
      { width: 10, height: 10, layers: [] }, { version: 1, height: 10, layers: [] }, [], "texto",
    ];
    for (const document of bad) {
      expect((await owner.from("design").insert({ ...newDesign, title: "Malo", document })).error?.code).toBe("23514");
      expect((await owner.from("design").update({ document }).eq("id", id)).error?.code).toBe("23514");
      expect((await owner.from("design_template").insert({ ...newTemplate, name: "Mala", document })).error?.code).toBe("23514");
    }
    const huge: Doc = { version: 1, width: 1080, height: 1080, layers: [{ id: "x", type: "text", text: "a".repeat(5 * 1024 * 1024 + 1024) }] };
    expect((await owner.rpc("save_design", { p_id: id, p_expected_version: 1, p_title: "Grande", p_document: huge })).error?.code).toBe("23514");
    expect(await version(id)).toBe(1);
  });

  it("crear y borrar diseño y plantilla deja eventos de auditoría", async () => {
    const owner = asUser(USER.owner);
    const id = await design(owner);
    const tpl = await template(owner);
    expect((await owner.from("design").delete().eq("id", id)).error).toBeNull();
    expect((await owner.from("design_template").delete().eq("id", tpl)).error).toBeNull();
    for (const [target, table, prefix] of [[id, "design", "design"], [tpl, "design_template", "design.template"]] as const) {
      const rows = await admin.from("audit_event").select("action,actor_user_id,membership_id")
        .eq("target_id", target).eq("target_table", table).order("id");
      expect(rows.error).toBeNull();
      expect(rows.data).toEqual([`${prefix}.create`, `${prefix}.delete`].map((action) => ({
        action, actor_user_id: USER.owner, membership_id: MEMBER.owner,
      })));
    }
  });
});
