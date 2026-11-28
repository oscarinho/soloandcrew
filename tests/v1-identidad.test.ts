import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IDENTITY_BUCKET } from "@/lib/identidad/mime";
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
  contractor: "00000000-0000-0000-0000-0000000000a3",
  viewer: "00000000-0000-0000-0000-0000000000a4",
};
const MEMBER = {
  owner: "00000000-0000-0000-0000-0000000000c1",
};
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

describe.skipIf(!hasDb)("V1 · aislamiento de la bóveda", () => {
  let admin: Db;
  const items = new Set<string>();
  const consents = new Set<string>();
  const objects = new Set<string>();
  const users = new Set<string>();
  const workspaces = new Set<string>();
  const agents = new Set<string>();

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth });
  });

  afterAll(async () => {
    if (objects.size) await admin.storage.from(IDENTITY_BUCKET).remove([...objects]);
    if (items.size) await admin.from("identity_item").delete().in("id", [...items]);
    if (consents.size) await admin.from("identity_consent").delete().in("id", [...consents]);
    if (agents.size) await admin.from("agent_grant").delete().in("id", [...agents]);
    if (workspaces.size) await admin.from("workspace").delete().in("id", [...workspaces]);
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  function item(workspaceId = WS, memberId = MEMBER.owner): TablesInsert<"identity_item"> & { id: string } {
    const id = randomUUID();
    items.add(id);
    return {
      id, workspace_id: workspaceId, owner_membership_id: memberId,
      kind: "photo", file_name: "pixel.png", storage_path: `${workspaceId}/${memberId}/${id}/pixel.png`,
      label: "Foto V1", mime_type: "image/png", size_bytes: PNG.length,
    };
  }

  function consent(workspaceId = WS, memberId = MEMBER.owner, purpose: TablesInsert<"identity_consent">["purpose"] = "reference_only") {
    const id = randomUUID();
    consents.add(id);
    return { id, workspace_id: workspaceId, owner_membership_id: memberId, purpose, granted: true };
  }

  async function addIdentity(db = asUser(USER.owner), row = item()) {
    expect((await db.from("identity_item").insert(row)).error).toBeNull();
    return row;
  }

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({ email: `v1-${randomUUID()}@example.test`, email_confirm: true });
    expect(error).toBeNull();
    const id = data.user!.id;
    users.add(id);
    return id;
  }

  async function addOwner(workspaceId: string, userId: string) {
    const id = randomUUID();
    const { error } = await admin.from("membership").insert({
      id, workspace_id: workspaceId, user_id: userId, role: "owner", status: "active",
    });
    expect(error).toBeNull();
    return id;
  }

  async function createWorkspace(userId: string) {
    const id = randomUUID();
    expect((await admin.from("workspace").insert({ id, name: "Otro espacio V1", created_by: userId })).error).toBeNull();
    workspaces.add(id);
    return id;
  }

  function upload(db: Db, path: string) {
    objects.add(path);
    return db.storage.from(IDENTITY_BUCKET).upload(path, PNG, { contentType: "image/png" });
  }

  async function expectNoReads(db: Db, itemId: string, consentId: string) {
    const media = await db.from("identity_item").select("id").eq("id", itemId);
    expect(media.error).toBeNull();
    expect(media.data).toEqual([]);
    const decisions = await db.from("identity_consent").select("id").eq("id", consentId);
    expect(decisions.error).toBeNull();
    expect(decisions.data).toEqual([]);
    expect((await db.rpc("identity_log_view", { p_item: itemId })).error?.code).toBe("42501");
  }

  async function expectNoWrites(db: Db, itemId: string, consentId: string) {
    expect((await db.from("identity_item").insert(item())).error?.code).toBe("42501");
    expect((await db.from("identity_consent").insert(consent(WS, MEMBER.owner, "voice_clone"))).error?.code).toBe("42501");
    const updates = [
      await db.from("identity_item").update({ label: "Cambio denegado" }).eq("id", itemId).select("id"),
      await db.from("identity_consent").update({ granted: false }).eq("id", consentId).select("id"),
      await db.from("identity_item").delete().eq("id", itemId).select("id"),
      await db.from("identity_consent").delete().eq("id", consentId).select("id"),
    ];
    for (const result of updates) {
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }
    expect((await admin.from("identity_item").select("label").eq("id", itemId).single()).data?.label).toBe("Foto V1");
    expect((await admin.from("identity_consent").select("granted").eq("id", consentId).single()).data?.granted).toBe(true);
  }

  it("el owner crea, lee, edita y borra sus archivos y consentimientos", async () => {
    const owner = asUser(USER.owner);
    const row = await addIdentity(owner);
    const decision = consent();
    expect((await owner.from("identity_consent").insert(decision)).error).toBeNull();

    expect((await owner.from("identity_item").select("id").eq("id", row.id).single()).data?.id).toBe(row.id);
    expect((await owner.from("identity_consent").select("id").eq("id", decision.id).single()).data?.id).toBe(decision.id);
    const edit = await owner.from("identity_item").update({ label: "Otra etiqueta", captured_on: "2026-11-28" })
      .eq("id", row.id).select("label,captured_on").single();
    expect(edit.data).toEqual({ label: "Otra etiqueta", captured_on: "2026-11-28" });
    expect((await owner.from("identity_consent").update({ granted: false }).eq("id", decision.id)
      .select("granted").single()).data?.granted).toBe(false);
    expect((await owner.from("identity_item").delete().eq("id", row.id).select("id").single()).data?.id).toBe(row.id);
    expect((await owner.from("identity_consent").delete().eq("id", decision.id).select("id").single()).data?.id).toBe(decision.id);

    for (const [id, actions] of [
      [row.id, ["identity.item.create", "identity.item.delete"]],
      [decision.id, ["identity.consent.grant", "identity.consent.revoke"]],
    ] as const) {
      const audit = await admin.from("audit_event").select("action,actor_user_id,membership_id,created_at")
        .eq("target_id", id).order("id");
      expect(audit.error).toBeNull();
      expect(audit.data).toEqual(actions.map((action) => ({
        action, actor_user_id: USER.owner, membership_id: MEMBER.owner, created_at: expect.any(String),
      })));
    }
  });

  it("employee, contractor y viewer no acceden a la bóveda", async () => {
    const row = await addIdentity();
    const decision = consent();
    expect((await admin.from("identity_consent").insert(decision)).error).toBeNull();
    for (const sub of [USER.employee, USER.contractor, USER.viewer]) {
      const db = asUser(sub);
      await expectNoReads(db, row.id, decision.id);
      await expectNoWrites(db, row.id, decision.id);
    }
    expect((await admin.from("identity_consent").delete().eq("id", decision.id)).error).toBeNull();
  });

  it("un segundo owner del espacio y un owner de otro espacio no ven los datos del primero", async () => {
    const firstUser = await newUser();
    const workspace = await createWorkspace(firstUser);
    const firstMember = await addOwner(workspace, firstUser);
    const firstOwner = asUser(firstUser);
    const row = await addIdentity(firstOwner, item(workspace, firstMember));
    const decision = consent(workspace, firstMember);
    expect((await firstOwner.from("identity_consent").insert(decision)).error).toBeNull();

    const sameOwner = await newUser();
    const sameMember = await addOwner(workspace, sameOwner);
    expect((await upload(firstOwner, row.storage_path)).error).toBeNull();
    for (const db of [asUser(sameOwner), asUser(USER.owner)]) {
      await expectNoReads(db, row.id, decision.id);
      expect((await db.storage.from(IDENTITY_BUCKET).download(row.storage_path)).error).not.toBeNull();
      expect((await upload(db, item(workspace, firstMember).storage_path)).error).not.toBeNull();
      expect((await db.from("audit_event").select("id").eq("target_id", row.id)).data).toEqual([]);
    }
    const wrongMember = item(workspace, sameMember);
    expect((await upload(firstOwner, wrongMember.storage_path)).error).not.toBeNull();
  });

  it("un agente del owner con read y propose no lee ni escribe", async () => {
    const row = await addIdentity();
    const decision = consent();
    expect((await admin.from("identity_consent").insert(decision)).error).toBeNull();
    const agent = randomUUID();
    expect((await admin.from("agent_grant").insert({
      id: agent, workspace_id: WS, name: "V1", on_behalf_of: MEMBER.owner, created_by: USER.owner, scopes: ["read", "propose"],
    })).error).toBeNull();
    agents.add(agent);
    const db = asUser(USER.owner, agent);
    await expectNoReads(db, row.id, decision.id);
    await expectNoWrites(db, row.id, decision.id);

    expect((await upload(asUser(USER.owner), row.storage_path)).error).toBeNull();
    expect((await db.storage.from(IDENTITY_BUCKET).download(row.storage_path)).error).not.toBeNull();
    expect((await upload(db, item().storage_path)).error).not.toBeNull();
    expect((await admin.from("identity_consent").delete().eq("id", decision.id)).error).toBeNull();
  });

  it("una membresía revocada queda fuera de sus archivos y decisiones", async () => {
    const user = await newUser();
    const workspace = await createWorkspace(user);
    const member = await addOwner(workspace, user);
    await addOwner(workspace, await newUser());
    const db = asUser(user);
    const row = await addIdentity(db, item(workspace, member));
    const decision = consent(workspace, member);
    expect((await db.from("identity_consent").insert(decision)).error).toBeNull();
    expect((await upload(db, row.storage_path)).error).toBeNull();

    expect((await admin.from("membership").update({ status: "revoked" }).eq("id", member)).error).toBeNull();
    await expectNoReads(db, row.id, decision.id);
    expect((await db.storage.from(IDENTITY_BUCKET).download(row.storage_path)).error).not.toBeNull();
  });

  it("rechaza una ruta incoherente, un MIME inválido y un tipo incoherente", async () => {
    const owner = asUser(USER.owner);
    for (const patch of [
      { storage_path: "otra/ruta.png" }, { mime_type: "image/svg+xml" }, { kind: "voice" },
    ] satisfies Partial<TablesInsert<"identity_item">>[]) {
      expect((await owner.from("identity_item").insert({ ...item(), ...patch })).error?.code).toBe("23514");
    }
  });

  it("Storage permite el directorio propio y excluye employee y viewer", async () => {
    const row = item();
    const owner = asUser(USER.owner);
    const bucket = owner.storage.from(IDENTITY_BUCKET);
    expect((await upload(owner, row.storage_path)).error).toBeNull();
    const info = await bucket.info(row.storage_path);
    expect(info.error).toBeNull();
    expect(info.data?.contentType ?? info.data?.metadata?.mimetype).toBe("image/png");
    expect(info.data?.size ?? info.data?.metadata?.size).toBe(PNG.length);
    const read = await bucket.download(row.storage_path);
    expect(read.error).toBeNull();
    expect(new Uint8Array(await read.data!.arrayBuffer())).toEqual(PNG);

    for (const sub of [USER.employee, USER.viewer]) {
      const db = asUser(sub);
      expect((await db.storage.from(IDENTITY_BUCKET).download(row.storage_path)).error).not.toBeNull();
      expect((await upload(db, item().storage_path)).error).not.toBeNull();
    }
    expect((await bucket.update(row.storage_path, PNG, { contentType: "image/png" })).error).not.toBeNull();
    expect((await bucket.remove([row.storage_path])).error).toBeNull();
    expect((await bucket.download(row.storage_path)).error).not.toBeNull();
  });

  it("identity_log_view devuelve la ruta al owner y audita la vista", async () => {
    const owner = asUser(USER.owner);
    const row = await addIdentity(owner);
    expect((await upload(owner, row.storage_path)).error).toBeNull();
    const view = await owner.rpc("identity_log_view", { p_item: row.id });
    expect(view.error).toBeNull();
    expect(view.data).toBe(row.storage_path);
    expect((await owner.storage.from(IDENTITY_BUCKET).createSignedUrl(view.data!, 300)).error).toBeNull();
    expect((await asUser(USER.employee).rpc("identity_log_view", { p_item: row.id })).error?.code).toBe("42501");
    const audit = await owner.from("audit_event").select("actor_user_id,membership_id")
      .eq("target_id", row.id).eq("action", "identity.item.view").single();
    const hidden = await asUser(USER.employee).from("audit_event").select("id").eq("target_id", row.id);
    expect(hidden.error).toBeNull();
    expect(hidden.data).toEqual([]);
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual({ actor_user_id: USER.owner, membership_id: MEMBER.owner });
  });

  it("identity_consent_active es falso por defecto y cambia con la última decisión", async () => {
    const owner = asUser(USER.owner);
    const decision = consent(WS, MEMBER.owner, "voice_clone");
    const args = { p_purpose: decision.purpose };
    expect((await owner.rpc("identity_consent_active", args)).data).toBe(false);
    expect((await owner.from("identity_consent").insert(decision)).error).toBeNull();
    expect((await owner.rpc("identity_consent_active", args)).data).toBe(true);
    expect((await asUser(USER.employee).rpc("identity_consent_active", args)).data).toBe(false);
    expect((await owner.from("identity_consent").update({ granted: false }).eq("id", decision.id)).error).toBeNull();
    expect((await owner.rpc("identity_consent_active", args)).data).toBe(false);
  });
});
