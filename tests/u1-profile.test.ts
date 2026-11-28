// U1 — RLS de profile y renombrar workspace. Mismo estilo que tests/rls-roles.test.ts:
// corre contra el Supabase local del job `db` de CI; sin SUPABASE_TEST_* se salta.
// Las filas del seed que se modifican se restauran al final de cada prueba.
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
const AGENT_EMPLOYEE = "00000000-0000-0000-0000-0000000000e2";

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

describe.skipIf(!hasDb)("U1 profile y nombre del espacio", () => {
  let admin: Db;
  const createdUsers: string[] = [];
  const createdWorkspaces: string[] = [];
  const createdMemberships: string[] = [];

  async function profileOf(userId: string) {
    const { data } = await admin.from("profile").select("display_name, timezone").eq("user_id", userId).single();
    return data;
  }

  async function restoreProfile(userId: string, row: { display_name: string; timezone: string } | null) {
    if (row) await admin.from("profile").update(row).eq("user_id", userId);
  }

  beforeAll(() => {
    admin = createClient<Database>(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    if (createdWorkspaces.length) await admin.from("workspace").delete().in("id", createdWorkspaces);
    if (createdMemberships.length) await admin.from("membership").delete().in("id", createdMemberships);
    for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  });

  it("1. cada usuario lee y edita su propio perfil", async () => {
    for (const sub of Object.values(USER)) {
      const before = await profileOf(sub);
      expect(before).not.toBeNull();
      const db = asUser(sub);
      try {
        const read = await db.from("profile").select("user_id").eq("user_id", sub);
        expect(read.error).toBeNull();
        expect(read.data).toEqual([{ user_id: sub }]);

        const upd = await db
          .from("profile")
          .update({ display_name: "U1 renombrado", timezone: "Europe/Madrid" })
          .eq("user_id", sub)
          .select("display_name, timezone");
        expect(upd.error).toBeNull();
        expect(upd.data).toEqual([{ display_name: "U1 renombrado", timezone: "Europe/Madrid" }]);
      } finally {
        await restoreProfile(sub, before);
      }
    }
  });

  it("2. nadie edita ni crea el perfil de otra persona", async () => {
    const before = await profileOf(USER.owner);
    const emp = asUser(USER.employee);

    const upd = await emp.from("profile").update({ display_name: "hackeado" }).eq("user_id", USER.owner).select("user_id");
    expect(upd.data ?? []).toEqual([]);
    expect(await profileOf(USER.owner)).toEqual(before);

    // Cambiar el user_id de la fila propia a la de otro tampoco pasa el WITH CHECK.
    const steal = await emp.from("profile").update({ user_id: USER.owner }).eq("user_id", USER.employee);
    expect(steal.error).not.toBeNull();

    // Insertar a nombre de otro (alguien sin perfil) choca con la RLS.
    const stranger = await admin.auth.admin.createUser({ email: `u1-sin-perfil-${randomUUID()}@example.test`, email_confirm: true });
    const strangerId = stranger.data.user!.id;
    createdUsers.push(strangerId);
    const ins = await emp.from("profile").insert({ user_id: strangerId, display_name: "falso" });
    expect(ins.error?.code).toBe("42501");

    // Y nadie borra perfiles (sin GRANT de DELETE para authenticated).
    const del = await asUser(USER.owner).from("profile").delete().eq("user_id", USER.owner);
    expect(del.error).not.toBeNull();
    expect(await profileOf(USER.owner)).toEqual(before);
  });

  it("3. un empleado lee el perfil del owner del mismo espacio", async () => {
    const r = await asUser(USER.employee).from("profile").select("user_id, display_name").eq("user_id", USER.owner);
    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(1);
  });

  it("3b. contractor y viewer leen el perfil del owner pero no el del employee", async () => {
    for (const sub of [USER.contractor, USER.viewer]) {
      const db = asUser(sub);
      const owner = await db.from("profile").select("user_id").eq("user_id", USER.owner);
      expect(owner.error).toBeNull();
      expect(owner.data).toEqual([{ user_id: USER.owner }]);

      const employee = await db.from("profile").select("user_id").eq("user_id", USER.employee);
      expect(employee.error).toBeNull();
      expect(employee.data).toEqual([]);

      const all = await db.from("profile").select("user_id");
      expect(all.data?.map((r) => r.user_id).sort()).toEqual([USER.owner, sub].sort());
    }
  });

  it("4. un usuario de otro workspace no lee perfiles del seed ni al revés", async () => {
    const { data, error } = await admin.auth.admin.createUser({
      email: `u1-otro-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    expect(error).toBeNull();
    const otherUser = data.user!.id;
    createdUsers.push(otherUser);

    const otherWs = randomUUID();
    expect((await admin.from("workspace").insert({ id: otherWs, name: "U1 otro", created_by: otherUser })).error).toBeNull();
    createdWorkspaces.push(otherWs);
    const mid = randomUUID();
    expect(
      (await admin.from("membership").insert({ id: mid, workspace_id: otherWs, user_id: otherUser, role: "owner", status: "active" }))
        .error,
    ).toBeNull();
    createdMemberships.push(mid);
    expect((await admin.from("profile").insert({ user_id: otherUser, display_name: "Otro dueño" })).error).toBeNull();

    const other = asUser(otherUser);
    const seen = await other.from("profile").select("user_id");
    expect(seen.error).toBeNull();
    expect(seen.data?.map((r) => r.user_id)).toEqual([otherUser]);

    for (const sub of Object.values(USER)) {
      const r = await asUser(sub).from("profile").select("user_id").eq("user_id", otherUser);
      expect(r.data).toEqual([]);
    }
  });

  it("5. un agente no escribe perfiles", async () => {
    const before = await profileOf(USER.employee);
    const agent = asUser(USER.employee, AGENT_EMPLOYEE);

    const upd = await agent.from("profile").update({ display_name: "por agente" }).eq("user_id", USER.employee).select("user_id");
    expect(upd.data ?? []).toEqual([]);
    expect(await profileOf(USER.employee)).toEqual(before);

    const ups = await agent
      .from("profile")
      .upsert({ user_id: USER.employee, display_name: "por agente" }, { onConflict: "user_id" });
    expect(ups.error).not.toBeNull();
    expect(await profileOf(USER.employee)).toEqual(before);
  });

  it("6. el viewer no renombra el workspace y el owner sí", async () => {
    const { data: ws } = await admin.from("workspace").select("name").eq("id", WS).single();
    const original = ws!.name;
    try {
      const viewer = await asUser(USER.viewer).from("workspace").update({ name: "U1 viewer" }).eq("id", WS).select("id");
      expect(viewer.data ?? []).toEqual([]);
      const employee = await asUser(USER.employee).from("workspace").update({ name: "U1 employee" }).eq("id", WS).select("id");
      expect(employee.data ?? []).toEqual([]);
      expect((await admin.from("workspace").select("name").eq("id", WS).single()).data?.name).toBe(original);

      const owner = await asUser(USER.owner).from("workspace").update({ name: "U1 owner" }).eq("id", WS).select("name");
      expect(owner.error).toBeNull();
      expect(owner.data).toEqual([{ name: "U1 owner" }]);
    } finally {
      await admin.from("workspace").update({ name: original }).eq("id", WS);
    }
  });
});
