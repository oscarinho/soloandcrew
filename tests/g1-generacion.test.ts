import { spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database, TablesInsert } from "@/lib/supabase/types";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
  dbUrl: process.env.SUPABASE_TEST_DB_URL ?? "",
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

const PROVIDER = "openai_compatible";
const BASE_URL = "https://api.openai.com/v1";
const KEY_FIRST = "sk-test-not-a-real-key-v4a1";
const KEY_SECOND = "sk-test-not-a-real-key-v4b2";
const owner = () => asUser(USER.owner);

function secretExists(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("El id de Vault no es válido.");
  const result = spawnSync("psql", [
    env.dbUrl, "-XqAt", "--set", "ON_ERROR_STOP=1", "-c",
    `set role service_role; select exists (select id from vault.secrets where id = '${id}'::uuid);`,
  ], { encoding: "utf8" });
  if (result.status !== 0) throw new Error("No se pudo comprobar el id en Vault con service_role.");
  return result.stdout.trim() === "t";
}

describe.skipIf(!hasDb)("G1 · credenciales, generación y biblioteca", () => {
  let admin: Db;
  const users = new Set<string>();
  const memberIds = new Set<string>();
  const workspaces = new Set<string>();
  const grants = new Set<string>();
  const agents = new Set<string>();
  const outputs = new Set<string>();
  const images: { id: string; bucket: string; path: string }[] = [];

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    await owner().rpc("gen_delete_api_key", { p_workspace: WS, p_provider: PROVIDER });
    if (grants.size) await admin.from("access_grant").delete().in("id", [...grants]);
    if (agents.size) await admin.from("agent_grant").delete().in("id", [...agents]);
    for (const { id, bucket, path } of images) {
      await admin.storage.from(bucket).remove([path]);
      await owner().rpc("gen_discard_image", { p_workspace: WS, p_id: id });
    }
    if (outputs.size) await admin.from("gen_output").delete().in("id", [...outputs]);
    if (workspaces.size) await admin.from("workspace").delete().in("id", [...workspaces]);
    if (memberIds.size) await admin.from("membership").delete().in("id", [...memberIds]);
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  async function newUser() {
    const { data, error } = await admin.auth.admin.createUser({ email: `g1-${randomUUID()}@example.test`, email_confirm: true });
    expect(error).toBeNull();
    const id = data.user!.id;
    users.add(id);
    return id;
  }

  async function addMember(workspaceId: string, userId: string, role: Database["public"]["Enums"]["member_role"]) {
    const id = randomUUID();
    expect((await admin.from("membership").insert({
      id, workspace_id: workspaceId, user_id: userId, role, status: "active",
    })).error).toBeNull();
    if (workspaceId === WS) memberIds.add(id);
    return id;
  }

  async function newWorkspace() {
    const sub = await newUser();
    const id = randomUUID();
    expect((await admin.from("workspace").insert({ id, name: "Otro espacio G1", created_by: sub })).error).toBeNull();
    workspaces.add(id);
    await addMember(id, sub, "owner");
    return { id, db: asUser(sub) };
  }

  async function newAgent() {
    const id = randomUUID();
    expect((await admin.from("agent_grant").insert({
      id, workspace_id: WS, name: "G1", on_behalf_of: MEMBER.owner, created_by: USER.owner, scopes: ["read", "propose"],
    })).error).toBeNull();
    agents.add(id);
    return asUser(USER.owner, id);
  }

  function save(db = owner(), key = KEY_FIRST, url = BASE_URL, workspaceId = WS) {
    return db.rpc("gen_save_api_key", { p_workspace: workspaceId, p_provider: PROVIDER, p_key: key, p_base_url: url });
  }

  function textOutput(workspaceId = WS): TablesInsert<"gen_output"> & { id: string } {
    const id = randomUUID();
    outputs.add(id);
    return { id, workspace_id: workspaceId, kind: "text", provider: PROVIDER, model: "modelo-prueba", title: "Salida G1", body: "Hola" };
  }

  function generate(db: Db, workspaceId = WS) {
    return db.rpc("gen_complete_text", { p_workspace: workspaceId, p_provider: PROVIDER, p_model: "modelo-prueba", p_prompt: "Hola" });
  }

  async function expectNoOutputWrite(db: Db, id: string) {
    expect((await db.from("gen_output").insert(textOutput())).error?.code).toBe("42501");
    const updated = await db.from("gen_output").update({ title: "No autorizado" }).eq("id", id).select("id");
    expect(updated.error).toBeNull();
    expect(updated.data).toEqual([]);
    const deleted = await db.from("gen_output").delete().eq("id", id).select("id");
    expect(deleted.error).toBeNull();
    expect(deleted.data).toEqual([]);
  }

  it("el owner guarda, recarga, reemplaza y borra la clave, con auditoría", async () => {
    const db = owner();
    const result = await save(db, ` ${KEY_FIRST} `, " https://api.openai.com:443/v1/ ");
    expect(result.error?.code).toBeUndefined();
    expect(result.data).toBe("v4a1");

    const read = await db.from("gen_credential").select("*").eq("workspace_id", WS).single();
    expect(read.error).toBeNull();
    expect(read.data).toMatchObject({ key_last4: "v4a1", provider: PROVIDER, base_url: BASE_URL });
    expect(JSON.stringify(read.data).includes(KEY_FIRST)).toBe(false);
    expect(Object.keys(read.data!).sort()).toEqual([
      "base_url", "created_at", "created_by", "id", "key_last4", "provider", "updated_at", "vault_secret_id", "workspace_id",
    ]);
    const vaultId = read.data!.vault_secret_id;
    if (env.dbUrl) expect(secretExists(vaultId)).toBe(true);

    expect((await db.from("gen_credential").select("key_last4").eq("workspace_id", WS).single()).data?.key_last4).toBe("v4a1");
    expect((await save(db, KEY_SECOND)).data).toBe("v4b2");
    const replaced = await db.from("gen_credential").select("vault_secret_id,key_last4").eq("workspace_id", WS).single();
    expect(replaced.data).toEqual({ vault_secret_id: vaultId, key_last4: "v4b2" });

    expect((await db.rpc("gen_delete_api_key", { p_workspace: WS, p_provider: PROVIDER })).error).toBeNull();
    expect((await db.from("gen_credential").select("id").eq("workspace_id", WS)).data).toEqual([]);
    if (env.dbUrl) expect(secretExists(vaultId)).toBe(false);

    const audit = await admin.from("audit_event").select("action,actor_user_id,membership_id")
      .eq("target_id", read.data!.id).order("id");
    expect(audit.error).toBeNull();
    expect(audit.data).toEqual(["gen.credential.save", "gen.credential.save", "gen.credential.delete"].map((action) => ({
      action, actor_user_id: USER.owner, membership_id: MEMBER.owner,
    })));
  });

  it("otros roles no gestionan claves y solo employee ve sus metadatos", async () => {
    expect((await save()).data).toBe("v4a1");
    const employee = asUser(USER.employee);
    const read = await employee.from("gen_credential").select("provider,key_last4").eq("workspace_id", WS).single();
    expect(read.error).toBeNull();
    expect(read.data).toEqual({ provider: PROVIDER, key_last4: "v4a1" });

    for (const db of [employee, asUser(USER.contractor), asUser(USER.viewer), await newAgent()]) {
      expect((await save(db)).error?.code).toBe("42501");
      expect((await db.rpc("gen_delete_api_key", { p_workspace: WS, p_provider: PROVIDER })).error?.code).toBe("42501");
      if (db === employee) continue;
      const cred = await db.from("gen_credential").select("id").eq("workspace_id", WS);
      expect(cred.error).toBeNull();
      expect(cred.data).toEqual([]);
      expect((await generate(db)).error?.code).toBe("42501");
      const image = await db.rpc("gen_complete_image", {
        p_workspace: WS, p_provider: PROVIDER, p_model: "modelo", p_prompt: "Prueba", p_size: "1024x1024",
      });
      expect(image.error?.code).toBe("42501");
    }
    expect((await owner().rpc("gen_delete_api_key", { p_workspace: WS, p_provider: PROVIDER })).error).toBeNull();
  });

  it("rechaza el acceso autenticado a Vault y las escrituras directas en credenciales y uso", async () => {
    const db = owner();
    for (const relation of ["secrets", "decrypted_secrets"]) {
      expect((await db.schema("vault" as "public").from(relation as "gen_credential").select("id")).error).not.toBeNull();
    }
    const read = await db.schema("private" as "public").rpc("gen_read_secret" as "gen_delete_api_key", {
      p_workspace: WS, p_provider: PROVIDER,
    });
    expect(read.error).not.toBeNull();

    expect((await db.from("gen_credential").insert({
      workspace_id: WS, provider: PROVIDER, vault_secret_id: randomUUID(), key_last4: "0000",
    })).error?.code).toBe("42501");
    expect((await db.from("gen_usage").insert({
      workspace_id: WS, provider: PROVIDER, model: "prueba", kind: "text", prompt_chars: 4, status: "error",
    })).error?.code).toBe("42501");
  });

  it("rechaza URLs no admitidas en SQL", async () => {
    for (const url of [
      "http://api.openai.com/v1", "https://localhost/v1", "https://127.0.0.1/v1", "https://[::1]/v1",
      "https://servidor.local/v1", "https://usuario@api.openai.com/v1", "https://api.openai.com:444/v1",
      "https://api.openai.com.example.test/v1", "https://api.openai.com/redir",
    ]) expect((await save(owner(), KEY_FIRST, url)).error?.code).toBe("22023");
  });

  it("aísla credenciales, salidas y uso entre espacios y registra el error sin enviar solicitudes", async () => {
    const other = await newWorkspace();
    const employee = await newUser();
    await addMember(other.id, employee, "employee");
    const deniedReaders = [asUser(USER.contractor), asUser(USER.viewer), await newAgent()];
    const usageBefore = await other.db.from("gen_usage").select("id").eq("workspace_id", other.id);
    expect(usageBefore.data).toEqual([]);

    for (const db of [other.db, asUser(employee)]) {
      const request = await generate(db, other.id);
      expect(request.error).toBeNull();
      expect(request.data).toEqual({ error: "credential_missing" });
    }

    const usage = await other.db.from("gen_usage")
      .select("credential_id,input_tokens,output_tokens,units,status,error_code,prompt_chars").eq("workspace_id", other.id);
    expect(usage.data).toEqual(Array.from({ length: 2 }, () => ({
      credential_id: null, input_tokens: null, output_tokens: null, units: null,
      status: "error", error_code: "credential_missing", prompt_chars: 4,
    })));

    expect((await save(other.db, KEY_FIRST, BASE_URL, other.id)).data).toBe("v4a1");
    expect((await other.db.from("gen_output").insert(textOutput(other.id))).error).toBeNull();
    for (const db of [owner(), ...deniedReaders]) {
      expect((await db.from("gen_credential").select("id").eq("workspace_id", other.id)).data).toEqual([]);
      expect((await db.from("gen_output").select("id").eq("workspace_id", other.id)).data).toEqual([]);
      expect((await db.from("gen_usage").select("id").eq("workspace_id", other.id)).data).toEqual([]);
    }

    const credential = await other.db.from("gen_credential").select("id").eq("workspace_id", other.id).single();
    expect(credential.error).toBeNull();
    const usageId = randomUUID();
    expect((await admin.from("gen_usage").insert({
      id: usageId, workspace_id: other.id, credential_id: credential.data!.id,
      provider: PROVIDER, model: "prueba", kind: "image", prompt_chars: 4, status: "ok", units: 1,
    })).error).toBeNull();
    expect((await other.db.rpc("gen_delete_api_key", { p_workspace: other.id, p_provider: PROVIDER })).error).toBeNull();
    expect((await other.db.from("gen_usage").select("credential_id,units").eq("id", usageId).single()).data)
      .toEqual({ credential_id: null, units: 1 });
  });

  it.each(["owner", "employee"] as const)("%s puede crear, leer, retitular y borrar salidas", async (role) => {
    const db = asUser(USER[role]);
    const row = textOutput();
    expect((await db.from("gen_output").insert(row)).error).toBeNull();
    expect((await db.from("gen_output").select("id,body").eq("id", row.id).single()).data).toEqual({ id: row.id, body: "Hola" });
    const title = await db.rpc("gen_retitle_output", { p_workspace: WS, p_id: row.id, p_title: "Título editado" });
    expect(title.error).toBeNull();
    expect(title.data).toBe(true);
    expect((await db.from("gen_output").select("title").eq("id", row.id).single()).data?.title).toBe("Título editado");
    expect((await db.from("gen_output").delete().eq("id", row.id).select("id").single()).data?.id).toBe(row.id);
  });

  it("contractor y viewer solo leen lo asignado, y el agente solo lee", async () => {
    const assigned = textOutput();
    const other = textOutput();
    expect((await owner().from("gen_output").insert([assigned, other])).error).toBeNull();
    for (const role of ["contractor", "viewer"] as const) {
      const sub = await newUser();
      const memberId = await addMember(WS, sub, role);
      const id = randomUUID();
      const result = await admin.from("access_grant").insert({
        id, workspace_id: WS, membership_id: memberId, resource_type: "project", resource_id: assigned.id, granted_by: USER.owner,
      });
      expect(result.error).toBeNull();
      grants.add(id);
      const db = asUser(sub);
      const visible = await db.from("gen_output").select("id").in("id", [assigned.id, other.id]);
      expect(visible.error).toBeNull();
      expect(visible.data).toEqual([{ id: assigned.id }]);
      await expectNoOutputWrite(db, assigned.id);
    }
    const agent = await newAgent();
    expect((await agent.from("gen_output").select("id").eq("id", assigned.id).single()).data?.id).toBe(assigned.id);
    await expectNoOutputWrite(agent, assigned.id);
  });

  it("registra imágenes en el bucket apropiado sin llamar a proveedores", async () => {
    const png = Uint8Array.from(Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFKsAAAAASUVORK5CYII=", "base64",
    ));
    const id = randomUUID();
    const path = `${WS}/${id}/imagen.png`;
    const db = owner();
    const record = await db.rpc("gen_record_image", {
      p_workspace: WS, p_id: id, p_model: "modelo-imagen", p_title: "Imagen de prueba", p_mime: "image/png",
      p_bytes: png.length, p_meta: { prompt: "imagen", model: "modelo-imagen", size: "1024x1024" },
    });
    expect(record.error).toBeNull();
    expect(["gen-output", "media-library"]).toContain(record.data);
    const bucket = record.data!;
    images.push({ id, bucket, path });

    const row = await db.from("gen_output").select("kind,body,storage_path,media_asset_id").eq("id", id).single();
    expect(row.data).toEqual({ kind: "image", body: "", storage_path: path, media_asset_id: bucket === "media-library" ? id : null });
    expect((await db.storage.from(bucket).upload(path, png, { contentType: "image/png" })).error).toBeNull();
    expect((await asUser(USER.employee).storage.from(bucket).createSignedUrl(path, 3600)).error).toBeNull();
    expect((await asUser(USER.viewer).storage.from(bucket).download(path)).error).not.toBeNull();

    expect((await db.storage.from(bucket).remove([path])).error).toBeNull();
    expect((await db.rpc("gen_discard_image", { p_workspace: WS, p_id: id })).error).toBeNull();
    expect((await db.from("gen_output").select("id").eq("id", id)).data).toEqual([]);
  });
});
