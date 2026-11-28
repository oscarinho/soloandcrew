// B1a — Brand kit: esquema, Storage y RLS (estilo N4: corre contra el Supabase
// local del job `db` de CI, con Storage; sin SUPABASE_TEST_* se salta).
// Usa un workspace propio para no chocar con el borrador único del seed.
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

type Db = SupabaseClient;

// IDs fijos de supabase/seed.sql
const SEED_WS = "00000000-0000-0000-0000-0000000000b1";
const SEED_OWNER = "00000000-0000-0000-0000-0000000000a1";
const SEED_VOICE = "Cercana y directa. Tuteamos y vamos al grano.";

const BUCKET = "brand-assets";
// PNG de 1x1 (los bytes no importan para las políticas; el MIME sí).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

function b64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(sub: string, extra: Record<string, unknown> = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, ...extra }),
  );
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function asUser(sub: string, extra: Record<string, unknown> = {}): Db {
  return createClient(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub, extra)}` } },
  });
}

const VALID = {
  colors: [{ name: "Primario", hex: "#112233" }],
  fonts: { heading: "Georgia", body: "Inter" },
  voice: "Clara y breve.",
  voice_examples: ["Hola, te cuento rápido."],
  avoid: ["tecnicismos"],
};

type Who = "owner" | "employee" | "delegate" | "contractor" | "viewer";
const WHO: Who[] = ["owner", "employee", "delegate", "contractor", "viewer"];
const ROLE: Record<Who, string> = {
  owner: "owner",
  employee: "employee",
  delegate: "employee",
  contractor: "contractor",
  viewer: "viewer",
};

describe.skipIf(!hasDb)("B1a brand kit", () => {
  let admin: Db;
  let anon: Db;
  const ws = randomUUID();
  const users = {} as Record<Who, string>;
  const members = Object.fromEntries(WHO.map((k) => [k, randomUUID()])) as Record<Who, string>;
  const agentGrant = randomUUID();
  const createdUsers: string[] = [];
  const uploaded: string[] = [];

  async function newUser(prefix: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${prefix}-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return data.user.id;
  }

  async function newDraft(db: Db): Promise<string> {
    const { data, error } = await db
      .from("brand_kit_version")
      .insert({ workspace_id: ws, ...VALID })
      .select("id, status")
      .single();
    expect(error).toBeNull();
    expect(data!.status).toBe("borrador");
    return data!.id as string;
  }

  async function draftId(): Promise<string> {
    const { data } = await admin
      .from("brand_kit_version")
      .select("id")
      .eq("workspace_id", ws)
      .eq("status", "borrador")
      .single();
    return data!.id as string;
  }

  beforeAll(async () => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
    anon = createClient(env.url, env.anonKey, { auth: noSession });

    for (const k of WHO) users[k] = await newUser(`b1a-${k}`);
    expect((await admin.from("workspace").insert({ id: ws, name: "B1a temporal", created_by: users.owner })).error).toBeNull();
    expect(
      (
        await admin.from("membership").insert(
          WHO.map((k) => ({ id: members[k], workspace_id: ws, user_id: users[k], role: ROLE[k], status: "active" })),
        )
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("agent_grant").insert({
          id: agentGrant,
          workspace_id: ws,
          on_behalf_of: members.owner,
          name: "B1a agente del dueño",
          scopes: ["read", "propose", "approve"],
          created_by: users.owner,
        })
      ).error,
    ).toBeNull();
  });

  afterAll(async () => {
    if (uploaded.length) await admin.storage.from(BUCKET).remove(uploaded);
    // La cascada del workspace borra versiones (también aprobadas) y auditoría.
    await admin.from("workspace").delete().eq("id", ws);
    // Tokens del test 7 en el workspace del seed: se dejan revocados (tienen audit_event).
    await admin
      .from("agent_grant")
      .update({ revoked_at: new Date().toISOString() })
      .eq("workspace_id", SEED_WS)
      .like("name", "B1a %")
      .is("revoked_at", null);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("1. un hex inválido falla", async () => {
    const owner = asUser(users.owner);
    for (const colors of [
      [{ name: "Malo", hex: "#12345" }],
      [{ name: "Malo", hex: "123456" }],
      [{ name: "Malo", hex: "#GGGGGG" }],
      [{ name: "", hex: "#123456" }],
      { name: "No es lista", hex: "#123456" },
    ]) {
      const { error } = await owner.from("brand_kit_version").insert({ workspace_id: ws, colors });
      expect(error?.code).toBe("23514");
    }
  });

  it("2. un segundo borrador falla", async () => {
    const owner = asUser(users.owner);
    const id = await newDraft(owner);
    expect((await owner.from("brand_kit_version").insert({ workspace_id: ws, ...VALID })).error?.code).toBe("23505");
    // También con service role: el índice parcial no depende de RLS.
    expect((await admin.from("brand_kit_version").insert({ workspace_id: ws })).error?.code).toBe("23505");
    // El borrador sí se edita.
    expect((await owner.from("brand_kit_version").update({ voice: "Editada" }).eq("id", id)).error).toBeNull();
    // Pero no se aprueba por update directo.
    const direct = await owner
      .from("brand_kit_version")
      .update({ status: "aprobada", approved_at: new Date().toISOString() })
      .eq("id", id);
    expect(direct.error?.code).toBe("42501");
  });

  it("3 y 4. aprueban owner y employee con delegación 'brand'; sin delegación no; la aprobada es inmutable", async () => {
    const owner = asUser(users.owner);
    const employee = asUser(users.employee);
    const delegate = asUser(users.delegate);
    const v1 = await draftId();

    expect((await employee.rpc("approve_brand_kit", { p_version: v1 })).error?.code).toBe("42501");
    expect((await asUser(users.viewer).rpc("approve_brand_kit", { p_version: v1 })).error?.code).toBe("42501");
    // Un agente nunca aprueba, aunque su concesión tenga 'approve' y el miembro sea owner.
    const byAgent = await asUser(users.owner, { agent_grant_id: agentGrant }).rpc("approve_brand_kit", { p_version: v1 });
    expect(byAgent.error?.code).toBe("42501");

    const approved = await owner.rpc("approve_brand_kit", { p_version: v1 });
    expect(approved.error).toBeNull();
    expect(approved.data).toBe(1);
    const audit = await admin.from("audit_event").select("action, actor_user_id").eq("target_id", v1);
    expect(audit.data).toEqual([{ action: "brand_kit.approve", actor_user_id: users.owner }]);

    // 3. Editar o borrar la aprobada falla (también con service role).
    expect((await owner.from("brand_kit_version").update({ voice: "Otra" }).eq("id", v1)).error?.code).toBe("55000");
    expect((await admin.from("brand_kit_version").update({ voice: "Otra" }).eq("id", v1)).error?.code).toBe("55000");
    expect((await admin.from("brand_kit_version").delete().eq("id", v1)).error?.code).toBe("55000");
    const after = await admin.from("brand_kit_version").select("voice, status").eq("id", v1).single();
    expect(after.data).toEqual({ voice: "Editada", status: "aprobada" });
    expect((await owner.rpc("approve_brand_kit", { p_version: v1 })).error?.code).toBe("55000");

    // 4. Employee sin delegación no; con delegación 'brand' (la crea la prueba) sí.
    const v2 = await newDraft(employee);
    expect((await delegate.rpc("approve_brand_kit", { p_version: v2 })).error?.code).toBe("42501");
    const delegation = await admin.from("approval_delegation").insert({
      workspace_id: ws,
      delegate_membership_id: members.delegate,
      proposal_type: "brand",
      granted_by: users.owner,
    });
    expect(delegation.error).toBeNull();
    const byDelegate = await delegate.rpc("approve_brand_kit", { p_version: v2 });
    expect(byDelegate.error).toBeNull();
    expect(byDelegate.data).toBe(2);
    // La delegación es del delegado, no de cualquier employee.
    const v3 = await newDraft(owner);
    expect((await employee.rpc("approve_brand_kit", { p_version: v3 })).error?.code).toBe("42501");
  });

  it("5. contractor y viewer no ven borradores; el agente lee pero no escribe", async () => {
    const all = await asUser(users.owner).from("brand_kit_version").select("status").eq("workspace_id", ws);
    expect(all.data!.map((r) => r.status).sort()).toEqual(["aprobada", "aprobada", "borrador"]);

    for (const who of [users.contractor, users.viewer]) {
      const db = asUser(who);
      const { data, error } = await db.from("brand_kit_version").select("status").eq("workspace_id", ws);
      expect(error).toBeNull();
      expect(data!.map((r) => r.status)).toEqual(["aprobada", "aprobada"]);
      expect((await db.from("brand_kit_version").insert({ workspace_id: ws })).error?.code).toBe("42501");
    }

    const agent = asUser(users.owner, { agent_grant_id: agentGrant });
    expect((await agent.from("brand_kit_version").select("id").eq("workspace_id", ws)).data).toHaveLength(3);
    const upd = await agent.from("brand_kit_version").update({ voice: "Del agente" }).eq("id", await draftId()).select("id");
    expect(upd.data ?? []).toHaveLength(0);

    // Otro workspace: nada.
    const other = await asUser(users.owner).from("brand_kit_version").select("id").eq("workspace_id", SEED_WS);
    expect(other.data).toHaveLength(0);
  });

  it("6. Storage: el owner sube a su carpeta y no a otra; el viewer no sube; un employee descarga", async () => {
    const owner = asUser(users.owner);
    const upload = async (db: Db, path: string) => {
      const res = await db.storage.from(BUCKET).upload(path, PNG, { contentType: "image/png" });
      if (!res.error) uploaded.push(path);
      return res.error;
    };

    const path = `${ws}/logos/${randomUUID()}.png`;
    expect(await upload(owner, path)).toBeNull();
    expect(await upload(owner, `${randomUUID()}/logos/${randomUUID()}.png`)).not.toBeNull();
    // Ruta fuera del formato <workspace>/logos/<uuid>.<ext>.
    expect(await upload(owner, `${ws}/otros/${randomUUID()}.png`)).not.toBeNull();
    expect(await upload(asUser(users.viewer), `${ws}/logos/${randomUUID()}.png`)).not.toBeNull();
    expect(
      await upload(asUser(users.owner, { agent_grant_id: agentGrant }), `${ws}/logos/${randomUUID()}.png`),
    ).not.toBeNull();

    const download = await asUser(users.employee).storage.from(BUCKET).download(path);
    expect(download.error).toBeNull();
    expect(download.data!.size).toBe(PNG.length);

    // Un miembro de otro workspace no lo descarga.
    expect((await asUser(SEED_OWNER).storage.from(BUCKET).download(path)).error).not.toBeNull();
  });

  it("7. mcp_get_context incluye la voz aprobada", async () => {
    const { data: token, error } = await asUser(SEED_OWNER).rpc("create_personal_token", {
      p_workspace: SEED_WS,
      p_name: `B1a contexto ${randomUUID()}`,
    });
    expect(error).toBeNull();
    const ctx = await anon.rpc("mcp_get_context", { p_token: token as string });
    expect(ctx.error).toBeNull();
    const voice = (ctx.data as { brand_voice: { voice: string; voice_examples: string[]; avoid: string[] } }).brand_voice;
    expect(voice.voice).toBe(SEED_VOICE);
    expect(voice.voice_examples.length).toBeGreaterThan(0);
    expect(voice.avoid.length).toBeGreaterThan(0);
  });
});
