// X1 — RLS y Storage contra el Supabase local del job db.
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MEDIA_BUCKET } from "@/lib/biblioteca/mime";
import type { Database, TablesInsert } from "@/lib/supabase/types";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);
const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

type Db = SupabaseClient<Database>;

const WS = "00000000-0000-0000-0000-0000000000b1";
const USER = {
  owner: "00000000-0000-0000-0000-0000000000a1",
  employee: "00000000-0000-0000-0000-0000000000a2",
  viewer: "00000000-0000-0000-0000-0000000000a4",
};
const MEMBER = {
  owner: "00000000-0000-0000-0000-0000000000c1",
  employee: "00000000-0000-0000-0000-0000000000c2",
};
const EMPLOYEE_AGENT = "00000000-0000-0000-0000-0000000000e2";
const PNG = Uint8Array.from(Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFKsAAAAASUVORK5CYII=",
  "base64",
));

function asUser(sub: string, agentGrantId?: string): Db {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub,
    role: "authenticated",
    aud: "authenticated",
    iat: now,
    exp: now + 3600,
    ...(agentGrantId ? { agent_grant_id: agentGrantId } : {}),
  })).toString("base64url");
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");

  return createClient<Database>(env.url, env.anonKey, {
    auth,
    global: { headers: { Authorization: `Bearer ${header}.${payload}.${signature}` } },
  });
}

describe.skipIf(!hasDb)("X1 · permisos de la biblioteca", () => {
  let admin: Db;
  const assetIds = new Set<string>();
  const grantIds = new Set<string>();
  const agentGrantIds = new Set<string>();
  const objectPaths = new Set<string>();
  const otherWorkspaceIds = new Set<string>();
  const createdUserIds = new Set<string>();
  const testMembershipIds = new Set<string>();

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth });
  });

  afterAll(async () => {
    if (objectPaths.size) await admin.storage.from(MEDIA_BUCKET).remove([...objectPaths]);
    if (grantIds.size) await admin.from("access_grant").delete().in("id", [...grantIds]);
    if (agentGrantIds.size) await admin.from("agent_grant").delete().in("id", [...agentGrantIds]);
    if (assetIds.size) await admin.from("media_asset").delete().in("id", [...assetIds]);
    // La auditoría del workspace del seed es inmutable.
    if (otherWorkspaceIds.size) await admin.from("workspace").delete().in("id", [...otherWorkspaceIds]);
    if (testMembershipIds.size) await admin.from("membership").delete().in("id", [...testMembershipIds]);
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
  });

  function newAsset(workspaceId = WS): TablesInsert<"media_asset"> & { id: string } {
    const id = randomUUID();
    assetIds.add(id);
    return {
      id,
      workspace_id: workspaceId,
      kind: "image",
      title: "Imagen X1",
      file_name: "pixel.png",
      storage_path: `${workspaceId}/${id}/pixel.png`,
      mime_type: "image/png",
      size_bytes: PNG.byteLength,
    };
  }

  function upload(db: Db, path: string) {
    objectPaths.add(path);
    return db.storage.from(MEDIA_BUCKET).upload(path, PNG, { contentType: "image/png" });
  }

  async function insertAsset(db = admin, row = newAsset()) {
    const result = await db.from("media_asset").insert(row);
    expect(result.error).toBeNull();
    return row;
  }

  async function createUser() {
    const user = await admin.auth.admin.createUser({
      email: `x1-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    expect(user.error).toBeNull();
    const userId = user.data.user!.id;
    createdUserIds.add(userId);
    return userId;
  }

  async function createOtherWorkspace() {
    const userId = await createUser();
    const id = randomUUID();
    const result = await admin.from("workspace").insert({ id, name: "Otro espacio X1", created_by: userId });
    expect(result.error).toBeNull();
    otherWorkspaceIds.add(id);
    const member = await admin.from("membership")
      .insert({ workspace_id: id, user_id: userId, role: "owner", status: "active" });
    expect(member.error).toBeNull();
    return { id, userId };
  }

  async function expectNoWrites(db: Db, assetId: string) {
    const insert = await db.from("media_asset").insert(newAsset());
    expect(insert.error?.code).toBe("42501");
    const update = await db.from("media_asset").update({ title: "Cambio denegado" }).eq("id", assetId).select("id");
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);
    const remove = await db.from("media_asset").delete().eq("id", assetId).select("id");
    expect(remove.error).toBeNull();
    expect(remove.data).toEqual([]);
    const original = await admin.from("media_asset").select("title").eq("id", assetId).single();
    expect(original.data?.title).toBe("Imagen X1");
  }

  it.each(["owner", "employee"] as const)("%s puede crear, leer, editar y borrar", async (role) => {
    const db = asUser(USER[role]);
    const row = await insertAsset(db);
    const read = await db.from("media_asset").select("id, origin, created_by, generation_meta").eq("id", row.id).single();
    expect(read.error).toBeNull();
    expect(read.data).toEqual({ id: row.id, origin: "uploaded", created_by: USER[role], generation_meta: {} });

    const update = await db.from("media_asset").update({
      title: "Otro título",
      tags: ["foto"],
      archived_at: new Date().toISOString(),
    }).eq("id", row.id).select("title, tags, archived_at").single();
    expect(update.error).toBeNull();
    expect(update.data).toMatchObject({ title: "Otro título", tags: ["foto"], archived_at: expect.any(String) });

    const remove = await db.from("media_asset").delete().eq("id", row.id).select("id").single();
    expect(remove.error).toBeNull();
    expect(remove.data?.id).toBe(row.id);
  });

  it("contractor y viewer solo leen los assets asignados y no escriben", async () => {
    const assigned = await insertAsset();
    const unassigned = await insertAsset();
    for (const path of [assigned.storage_path, unassigned.storage_path]) {
      expect((await upload(asUser(USER.owner), path)).error).toBeNull();
    }

    for (const role of ["contractor", "viewer"] as const) {
      // Otras suites consultan las concesiones de los usuarios del seed en paralelo.
      const userId = await createUser();
      const membershipId = randomUUID();
      const membership = await admin.from("membership").insert({
        id: membershipId, workspace_id: WS, user_id: userId, role, status: "active",
      });
      expect(membership.error).toBeNull();
      testMembershipIds.add(membershipId);

      const id = randomUUID();
      const { error } = await admin.from("access_grant").insert({
        id,
        workspace_id: WS,
        membership_id: membershipId,
        resource_type: "project",
        resource_id: assigned.id,
        granted_by: USER.owner,
      });
      expect(error).toBeNull();
      grantIds.add(id);

      const db = asUser(userId);
      const read = await db.from("media_asset").select("id").in("id", [assigned.id, unassigned.id]);
      expect(read.error).toBeNull();
      expect(read.data).toEqual([{ id: assigned.id }]);
      const storage = db.storage.from(MEDIA_BUCKET);
      expect((await storage.download(assigned.storage_path)).error).toBeNull();
      expect((await storage.download(unassigned.storage_path)).error).not.toBeNull();
      await expectNoWrites(db, assigned.id);
    }
  });

  it("aísla la fila y el objeto en ambos sentidos entre workspaces", async () => {
    const other = await createOtherWorkspace();
    const ours = await insertAsset();
    const theirs = await insertAsset(admin, newAsset(other.id));
    expect((await upload(asUser(USER.owner), ours.storage_path)).error).toBeNull();
    expect((await upload(asUser(other.userId), theirs.storage_path)).error).toBeNull();

    for (const [userId, row] of [[other.userId, ours], [USER.owner, theirs]] as const) {
      const db = asUser(userId);
      const read = await db.from("media_asset").select("id").eq("id", row.id);
      expect(read.error).toBeNull();
      expect(read.data).toEqual([]);
      expect((await db.storage.from(MEDIA_BUCKET).download(row.storage_path)).error).not.toBeNull();
    }
  });

  it("el agente con scope read lee filas y objetos, pero no escribe", async () => {
    const row = await insertAsset();
    const owner = asUser(USER.owner);
    expect((await upload(owner, row.storage_path)).error).toBeNull();

    const agent = asUser(USER.employee, EMPLOYEE_AGENT);
    const read = await agent.from("media_asset").select("id").eq("id", row.id);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([{ id: row.id }]);
    const storage = agent.storage.from(MEDIA_BUCKET);
    expect((await storage.download(row.storage_path)).error).toBeNull();
    expect((await upload(agent, newAsset().storage_path)).error).not.toBeNull();
    await storage.remove([row.storage_path]);
    expect((await owner.storage.from(MEDIA_BUCKET).download(row.storage_path)).error).toBeNull();
    await expectNoWrites(agent, row.id);

    const id = randomUUID();
    const grant = await admin.from("agent_grant").insert({
      id, workspace_id: WS, on_behalf_of: MEMBER.employee, name: "X1 sin lectura",
      scopes: ["propose"], created_by: USER.owner,
    });
    expect(grant.error).toBeNull();
    agentGrantIds.add(id);

    const limited = asUser(USER.employee, id);
    const denied = await limited.from("media_asset").select("id").eq("id", row.id);
    expect(denied.error).toBeNull();
    expect(denied.data).toEqual([]);
    expect((await limited.storage.from(MEDIA_BUCKET).download(row.storage_path)).error).not.toBeNull();
  });

  it("rechaza una ruta que no corresponde, MIME inválido, tipo incoherente y etiquetas inválidas", async () => {
    const db = asUser(USER.owner);
    for (const patch of [
      { storage_path: `${WS}/otra/ruta.png` },
      { mime_type: "image/svg+xml" },
      { kind: "audio" },
      { tags: ["MAYÚSCULA"] },
      { tags: ["x".repeat(41)] },
      { tags: Array.from({ length: 21 }, (_, index) => `tag${index}`) },
    ] satisfies Partial<TablesInsert<"media_asset">>[]) {
      const result = await db.from("media_asset").insert({ ...newAsset(), ...patch });
      expect(result.error?.code).toBe("23514");
    }
  });

  it("Storage permite subir primero, exige una fila para leer y aplica los roles a las escrituras", async () => {
    const row = newAsset();
    const owner = asUser(USER.owner);
    const bucket = owner.storage.from(MEDIA_BUCKET);
    expect((await upload(owner, row.storage_path)).error).toBeNull();
    expect((await bucket.download(row.storage_path)).error).not.toBeNull();

    await insertAsset(owner, row);
    const fetched = await bucket.download(row.storage_path);
    expect(fetched.error).toBeNull();
    expect(new Uint8Array(await fetched.data!.arrayBuffer())).toEqual(PNG);
    const signed = await bucket.createSignedUrl(row.storage_path, 3600);
    expect(signed.error).toBeNull();
    expect(signed.data?.signedUrl).toBeTruthy();
    expect((await bucket.update(row.storage_path, PNG, { contentType: "image/png" })).error).not.toBeNull();

    const other = await createOtherWorkspace();
    expect((await upload(owner, newAsset(other.id).storage_path)).error).not.toBeNull();
    expect((await upload(owner, `no-es-uuid/${row.id}/pixel.png`)).error).not.toBeNull();
    expect((await upload(asUser(USER.viewer), newAsset().storage_path)).error).not.toBeNull();

    const removed = await bucket.remove([row.storage_path]);
    expect(removed.error).toBeNull();
    expect((await bucket.download(row.storage_path)).error).not.toBeNull();
    expect((await owner.from("media_asset").delete().eq("id", row.id)).error).toBeNull();
  });

  it("audita la creación y el borrado con la persona, membresía y hora", async () => {
    const owner = asUser(USER.owner);
    const row = await insertAsset(owner);
    const remove = await owner.from("media_asset").delete().eq("id", row.id);
    expect(remove.error).toBeNull();

    const audit = await admin.from("audit_event")
      .select("action, actor_type, actor_user_id, membership_id, created_at, agent_grant_id")
      .eq("target_table", "media_asset").eq("target_id", row.id).order("id");
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual(["media.create", "media.delete"].map((action) => ({
      action,
      actor_type: "person",
      actor_user_id: USER.owner,
      membership_id: MEMBER.owner,
      created_at: expect.any(String),
      agent_grant_id: null,
    })));
  });
});
