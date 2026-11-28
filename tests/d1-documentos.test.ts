import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database, Json, TablesInsert } from "@/lib/supabase/types";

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

const content: Json = [{
  type: "heading", content: [{ type: "text", text: "Organización" }],
  children: [{ type: "paragraph", content: [{ type: "text", text: "telescopio" }] }],
}];

describe.skipIf(!hasDb)("D1 · documentos y árbol compartido", () => {
  let admin: Db;
  const docs = new Set<string>();
  const grants = new Set<string>();
  const users = new Set<string>();
  const members = new Set<string>();
  const workspaces = new Set<string>();

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });
  afterAll(async () => {
    if (grants.size) await admin.from("access_grant").delete().in("id", [...grants]);
    if (docs.size) await admin.from("doc").delete().in("id", [...docs]);
    if (workspaces.size) await admin.from("workspace").delete().in("id", [...workspaces]);
    if (members.size) await admin.from("membership").delete().in("id", [...members]);
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  function fixture(data: Partial<TablesInsert<"doc">> = {}) {
    const row = { id: randomUUID(), workspace_id: WS, title: "Documento D1", ...data };
    docs.add(row.id);
    return row;
  }

  async function insert(db = admin, data: Partial<TablesInsert<"doc">> = {}) {
    const row = fixture(data);
    const result = await db.from("doc").insert(row).select("id,version").single();
    expect(result.error).toBeNull();
    expect(result.data).toEqual({ id: row.id, version: 1 });
    return row;
  }

  async function newUser(role: "owner" | "contractor" | "viewer", target?: string, workspaceId = WS) {
    const user = await admin.auth.admin.createUser({ email: `d1-${randomUUID()}@example.test`, email_confirm: true });
    expect(user.error).toBeNull();
    const id = user.data.user!.id;
    users.add(id);
    const ws = role === "owner" ? randomUUID() : workspaceId;
    if (role === "owner") {
      expect((await admin.from("workspace").insert({ id: ws, name: "Otro espacio D1", created_by: id })).error).toBeNull();
      workspaces.add(ws);
    }
    const memberId = randomUUID();
    expect((await admin.from("membership").insert({ id: memberId, workspace_id: ws, user_id: id, role, status: "active" })).error).toBeNull();
    if (ws === WS) members.add(memberId);
    if (target) {
      const grant = randomUUID();
      expect((await admin.from("access_grant").insert({
        id: grant, workspace_id: ws, membership_id: memberId, resource_type: "project", resource_id: target, granted_by: USER.owner,
      })).error).toBeNull();
      grants.add(grant);
    }
    return { db: asUser(id), ws };
  }

  function save(db: Db, id: string, version: number, blocks = content) {
    return db.rpc("save_doc", { p_id: id, p_expected_version: version, p_title: "Inventario", p_content: blocks });
  }

  it.each(["owner", "employee"] as const)("%s crea, lee, actualiza y borra y la búsqueda encuentra título y cuerpo", async (role) => {
    const db = asUser(USER[role]);
    const row = await insert(db, { icon: "📘" });
    const saved = await save(db, row.id, 1);
    expect(saved.error).toBeNull();
    expect(saved.data).toBe(2);
    const read = await db.from("doc").select("title,content,version,updated_by").eq("id", row.id).single();
    expect(read.error).toBeNull();
    expect(read.data).toEqual({ title: "Inventario", content, version: 2, updated_by: USER[role] });

    for (const term of ["inventario", "telescopio", "organización"]) {
      const search = await db.from("doc").select("id").eq("id", row.id).textSearch("search_tsv", term, {
        config: "spanish", type: "websearch",
      });
      expect(search.error).toBeNull();
      expect(search.data).toEqual([{ id: row.id }]);
    }
    const metadata = await db.from("doc").update({ tags: ["archivo"], archived_at: new Date().toISOString() })
      .eq("id", row.id).select("tags,version").single();
    expect(metadata.data).toEqual({ tags: ["archivo"], version: 2 });
    expect((await db.from("doc").delete().eq("id", row.id).select("id").single()).data?.id).toBe(row.id);
  });

  it("save_doc rechaza una versión vieja y detecta cambios solo de título", async () => {
    const db = asUser(USER.owner);
    const row = await insert(db, { content, title: "Original" });
    expect((await save(db, row.id, 1)).data).toBe(2);
    const stale = await save(db, row.id, 1, []);
    expect(stale.error?.code).toBe("40001");
    expect(stale.error?.message).toBe("version_conflict");
    expect((await db.from("doc").select("content").eq("id", row.id).single()).data?.content).toEqual(content);
  });

  it("impide ciclos y subárboles que pasen del octavo nivel", async () => {
    const db = asUser(USER.owner);
    const root = await insert(db);
    const child = await insert(db, { parent_id: root.id });
    const self = fixture();
    expect((await db.from("doc").insert({ ...self, parent_id: self.id })).error?.code).toBe("23514");
    expect((await db.from("doc").update({ parent_id: child.id }).eq("id", root.id)).error?.code).toBe("23514");

    let parent = child.id;
    let seventh = child.id;
    for (let level = 3; level <= 8; level += 1) {
      parent = (await insert(db, { parent_id: parent })).id;
      if (level === 7) seventh = parent;
    }
    expect((await db.from("doc").insert(fixture({ parent_id: parent }))).error?.code).toBe("23514");
    const branch = await insert(db);
    await insert(db, { parent_id: branch.id });
    expect((await db.from("doc").update({ parent_id: seventh }).eq("id", branch.id)).error?.code).toBe("23514");
    const laterParent = fixture();
    expect((await db.from("doc").insert([fixture({ parent_id: laterParent.id }), laterParent])).error?.code).toBe("23503");
  });

  it("contractor ve una rama asignada, edita y crea subdocumentos en ella", async () => {
    // El espacio temporal permite limpiar también las auditorías del contractor.
    const { ws } = await newUser("owner");
    const root = await insert(admin, { workspace_id: ws });
    const shared = await insert(admin, { workspace_id: ws, parent_id: root.id, title: "Compartido" });
    const child = await insert(admin, { workspace_id: ws, parent_id: shared.id });
    const sibling = await insert(admin, { workspace_id: ws, parent_id: root.id });
    const { db } = await newUser("contractor", shared.id, ws);
    const seen = await db.from("doc").select("id").in("id", [root.id, shared.id, child.id, sibling.id]);
    expect(seen.error).toBeNull();
    expect(seen.data?.map(({ id }) => id).sort()).toEqual([shared.id, child.id].sort());
    expect((await save(db, child.id, 1)).data).toBe(2);
    expect((await db.from("doc").insert(fixture({ workspace_id: ws }))).error?.code).toBe("42501");
    expect((await db.from("doc").insert(fixture({ workspace_id: ws, parent_id: sibling.id }))).error?.code).toBe("42501");
    expect((await db.from("doc").update({ parent_id: null }).eq("id", child.id)).error?.code).toBe("42501");
    const created = await insert(db, { workspace_id: ws, parent_id: child.id });
    expect((await db.from("doc").select("id").eq("id", created.id)).data).toEqual([{ id: created.id }]);
    expect((await db.from("doc").delete().eq("id", child.id).select("id")).data).toEqual([]);
  });

  it("viewer asignado y agente con read leen sin modificar la rama", async () => {
    const root = await insert();
    const child = await insert(admin, { parent_id: root.id });
    const unassigned = await insert();
    const viewer = (await newUser("viewer", root.id)).db;
    const agent = asUser(USER.employee, "00000000-0000-0000-0000-0000000000e2");
    expect((await viewer.from("doc").select("id").eq("id", unassigned.id)).data).toEqual([]);
    for (const db of [viewer, agent]) {
      expect((await db.from("doc").select("id").eq("id", child.id)).data).toEqual([{ id: child.id }]);
      expect((await db.from("doc").insert(fixture({ parent_id: child.id }))).error?.code).toBe("42501");
      expect((await db.from("doc").update({ title: "Denegado" }).eq("id", child.id).select("id")).data).toEqual([]);
      expect((await db.from("doc").delete().eq("id", child.id).select("id")).data).toEqual([]);
      expect((await save(db, child.id, 1)).error?.code).toBe("42501");
    }
  });

  it("otro workspace no ve ni enlaza documentos ajenos", async () => {
    const row = await insert();
    const { db, ws } = await newUser("owner");
    expect((await db.from("doc").select("id").eq("id", row.id)).data).toEqual([]);
    expect((await db.from("doc").insert(fixture({ workspace_id: ws, parent_id: row.id }))).error?.code).toBe("23503");
  });

  it("rechaza contenido que no sea arreglo y etiquetas fuera de contrato", async () => {
    const db = asUser(USER.owner);
    expect((await db.from("doc").insert(fixture({ content: { type: "paragraph" } }))).error?.code).toBe("23514");
    expect((await db.from("doc").insert(fixture({ tags: ["Con Mayúsculas"] }))).error?.code).toBe("23514");
  });

  it("crear y borrar deja auditoría y borra los subdocumentos", async () => {
    const db = asUser(USER.owner);
    const root = await insert(db);
    const child = await insert(db, { parent_id: root.id });
    expect((await db.from("doc").delete().eq("id", root.id)).error).toBeNull();
    expect((await db.from("doc").select("id").in("id", [root.id, child.id])).data).toEqual([]);
    const events = await admin.from("audit_event").select("action,actor_user_id,membership_id")
      .eq("target_table", "doc").eq("target_id", root.id).order("id");
    expect(events.error).toBeNull();
    expect(events.data).toEqual(["doc.create", "doc.delete"].map((action) => ({
      action, actor_user_id: USER.owner, membership_id: MEMBER.owner,
    })));
  });
});
