// C3b — RLS y triggers de task. Estilo N4: corre contra el Supabase local del job
// `db` de CI; sin SUPABASE_TEST_* se salta.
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
const WS = "00000000-0000-0000-0000-0000000000b1";
const USER = {
  owner: "00000000-0000-0000-0000-0000000000a1",
  employee: "00000000-0000-0000-0000-0000000000a2",
  viewer: "00000000-0000-0000-0000-0000000000a4",
  crmContractor: "00000000-0000-0000-0000-0000000000a5",
} as const;
const MEMBER = { crmContractor: "00000000-0000-0000-0000-0000000000c5" } as const;
const AGENT_EMPLOYEE_READ = "00000000-0000-0000-0000-0000000000e2";
const COMPANY = { assigned: "00000000-0000-0000-0000-000000000201", other: "00000000-0000-0000-0000-000000000202" };
const CONTACT = {
  assigned: "00000000-0000-0000-0000-000000000211",
  other: "00000000-0000-0000-0000-000000000212",
  noCompany: "00000000-0000-0000-0000-000000000213",
};
const OPP = { other: "00000000-0000-0000-0000-000000000222" };
const TASK = {
  overdue: "00000000-0000-0000-0000-000000000241", // 0211 → 0201
  today: "00000000-0000-0000-0000-000000000242", // 0212 → 0202
  future: "00000000-0000-0000-0000-000000000243", // 0211 + 0221 → 0201
  contractorNoCompany: "00000000-0000-0000-0000-000000000244", // asignada a c5, sin empresa
};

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
  return createClient(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub, agentGrantId)}` } },
  });
}

function ids(rows: { id: string }[] | null): string[] {
  return (rows ?? []).map((r) => r.id).sort();
}

describe.skipIf(!hasDb)("C3b tareas: RLS, alcance y triggers", () => {
  let admin: Db;
  const created: string[] = [];
  const createdUsers: string[] = [];
  const createdWorkspaces: string[] = [];
  const createdMemberships: string[] = [];
  let contractorRevoked = false;

  async function adminTask(fields: Record<string, unknown>): Promise<string> {
    const { data, error } = await admin
      .from("task")
      .insert({ workspace_id: WS, title: "C3b tarea", ...fields })
      .select("id")
      .single();
    expect(error).toBeNull();
    created.push(data!.id as string);
    return data!.id as string;
  }

  beforeAll(() => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    if (contractorRevoked) {
      await admin.from("membership").update({ status: "active" }).eq("id", MEMBER.crmContractor);
    }
    if (created.length) await admin.from("task").delete().in("id", created);
    if (createdWorkspaces.length) await admin.from("workspace").delete().in("id", createdWorkspaces);
    if (createdMemberships.length) await admin.from("membership").delete().in("id", createdMemberships);
    for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  });

  it("1. company_id se hereda del contacto y de la oportunidad", async () => {
    const db = asUser(USER.owner);
    const fromContact = await db
      .from("task")
      .insert({ workspace_id: WS, title: "Seguimiento", contact_id: CONTACT.assigned })
      .select("id, company_id")
      .single();
    expect(fromContact.error).toBeNull();
    created.push(fromContact.data!.id);
    expect(fromContact.data!.company_id).toBe(COMPANY.assigned);

    const fromOpp = await db
      .from("task")
      .insert({ workspace_id: WS, title: "Seguimiento opp", opportunity_id: OPP.other })
      .select("id, company_id")
      .single();
    expect(fromOpp.error).toBeNull();
    created.push(fromOpp.data!.id);
    expect(fromOpp.data!.company_id).toBe(COMPANY.other);

    const noCompany = await db
      .from("task")
      .insert({ workspace_id: WS, title: "Sin empresa", contact_id: CONTACT.noCompany })
      .select("id, company_id")
      .single();
    expect(noCompany.error).toBeNull();
    created.push(noCompany.data!.id);
    expect(noCompany.data!.company_id).toBeNull();
  });

  it("2. completed_at se pone al pasar a hecho y se limpia al volver", async () => {
    const db = asUser(USER.employee);
    const ins = await db
      .from("task")
      .insert({ workspace_id: WS, title: "Cerrar", completed_at: "2020-01-01T00:00:00Z" })
      .select("id, completed_at")
      .single();
    expect(ins.error).toBeNull();
    created.push(ins.data!.id);
    // El cliente no escribe completed_at.
    expect(ins.data!.completed_at).toBeNull();

    const done = await db.from("task").update({ status: "hecho" }).eq("id", ins.data!.id).select("completed_at").single();
    expect(done.error).toBeNull();
    expect(done.data!.completed_at).not.toBeNull();

    const again = await db.from("task").update({ title: "Cerrar ya" }).eq("id", ins.data!.id).select("completed_at").single();
    expect(again.data!.completed_at).toBe(done.data!.completed_at);

    const back = await db.from("task").update({ status: "en_curso" }).eq("id", ins.data!.id).select("completed_at").single();
    expect(back.error).toBeNull();
    expect(back.data!.completed_at).toBeNull();
  });

  it("3. contractor: solo tareas de su empresa o asignadas a él", async () => {
    const db = asUser(USER.crmContractor);
    const { data, error } = await db.from("task").select("id").in("id", Object.values(TASK));
    expect(error).toBeNull();
    expect(ids(data)).toEqual([TASK.overdue, TASK.future, TASK.contractorNoCompany].sort());

    // Crea en su empresa; no sin empresa ni en otra.
    const own = await db
      .from("task")
      .insert({ workspace_id: WS, title: "Mío", contact_id: CONTACT.assigned })
      .select("id")
      .single();
    expect(own.error).toBeNull();
    created.push(own.data!.id);
    expect((await db.from("task").insert({ workspace_id: WS, title: "Sin empresa" })).error).not.toBeNull();
    expect(
      (await db.from("task").insert({ workspace_id: WS, title: "Ajena", contact_id: CONTACT.other })).error,
    ).not.toBeNull();

    // No actualiza tareas ajenas ni borra.
    const upd = await db.from("task").update({ title: "x" }).eq("id", TASK.today).select("id");
    expect(upd.data ?? []).toHaveLength(0);
    const del = await db.from("task").delete().eq("id", own.data!.id).select("id");
    expect(del.data ?? []).toHaveLength(0);
  });

  it("4. el asignado actualiza su tarea fuera de su alcance, sin cambiar enlaces", async () => {
    const outside = await adminTask({ contact_id: CONTACT.other, assignee_membership_id: MEMBER.crmContractor });
    const db = asUser(USER.crmContractor);

    const seen = await db.from("task").select("id, company_id").eq("id", outside).single();
    expect(seen.error).toBeNull();
    expect(seen.data!.company_id).toBe(COMPANY.other);

    const done = await db.from("task").update({ status: "hecho" }).eq("id", outside).select("status");
    expect(done.error).toBeNull();
    expect(done.data).toHaveLength(1);

    // Ni reasignar ni mover a otro contacto.
    expect((await db.from("task").update({ assignee_membership_id: null }).eq("id", outside)).error).not.toBeNull();
    expect((await db.from("task").update({ contact_id: CONTACT.assigned }).eq("id", outside)).error).not.toBeNull();
    const after = await admin.from("task").select("assignee_membership_id, contact_id").eq("id", outside).single();
    expect(after.data).toEqual({ assignee_membership_id: MEMBER.crmContractor, contact_id: CONTACT.other });
  });

  it("5. el viewer lee su alcance y no escribe", async () => {
    const db = asUser(USER.viewer);
    const { data } = await db.from("task").select("id").in("id", Object.values(TASK));
    expect(ids(data)).toEqual([TASK.overdue, TASK.future].sort());

    expect(
      (await db.from("task").insert({ workspace_id: WS, title: "Viewer", contact_id: CONTACT.assigned })).error,
    ).not.toBeNull();
    const upd = await db.from("task").update({ status: "hecho" }).eq("id", TASK.overdue).select("id");
    expect(upd.data ?? []).toHaveLength(0);
    const del = await db.from("task").delete().eq("id", TASK.overdue).select("id");
    expect(del.data ?? []).toHaveLength(0);
  });

  it("6. el agente con scope read lee y no escribe", async () => {
    const db = asUser(USER.employee, AGENT_EMPLOYEE_READ);
    const { data } = await db.from("task").select("id").in("id", Object.values(TASK));
    expect(ids(data)).toEqual(Object.values(TASK).sort());
    expect((await db.from("task").insert({ workspace_id: WS, title: "Agente" })).error).not.toBeNull();
    const upd = await db.from("task").update({ status: "hecho" }).eq("id", TASK.today).select("id");
    expect(upd.data ?? []).toHaveLength(0);
  });

  it("7. owner y employee borran; queda auditoría", async () => {
    const id = await adminTask({ contact_id: CONTACT.assigned });
    const del = await asUser(USER.employee).from("task").delete().eq("id", id).select("id");
    expect(del.data).toHaveLength(1);
    const audit = await admin.from("audit_event").select("action").eq("target_id", id).eq("action", "crm.task.delete");
    expect(audit.data).toHaveLength(1);
  });

  it("8. el owner de otro workspace no ve ni escribe tareas de WS", async () => {
    const { data, error } = await admin.auth.admin.createUser({
      email: `c3b-otro-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    const owner = data.user.id;
    createdUsers.push(owner);
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "C3b otro", created_by: owner })).error).toBeNull();
    createdWorkspaces.push(ws);
    const mid = randomUUID();
    expect(
      (await admin.from("membership").insert({ id: mid, workspace_id: ws, user_id: owner, role: "owner", status: "active" }))
        .error,
    ).toBeNull();
    createdMemberships.push(mid);

    const outsider = asUser(owner);
    const seen = await outsider.from("task").select("id").eq("workspace_id", WS);
    expect(seen.error).toBeNull();
    expect(seen.data).toEqual([]);

    const ins = await outsider.from("task").insert({ workspace_id: WS, title: "C3b intrusa" });
    expect(ins.error?.code).toBe("42501");
    const upd = await outsider.from("task").update({ title: "x" }).eq("id", TASK.today).select("id");
    expect(upd.data ?? []).toHaveLength(0);
  });

  it("9. un asignado revocado deja de ver y de actualizar su tarea", async () => {
    const outside = await adminTask({ contact_id: CONTACT.other, assignee_membership_id: MEMBER.crmContractor });
    const db = asUser(USER.crmContractor);
    expect((await db.from("task").select("id").eq("id", outside)).data).toHaveLength(1);

    contractorRevoked = true;
    expect((await admin.from("membership").update({ status: "revoked" }).eq("id", MEMBER.crmContractor)).error).toBeNull();
    try {
      const seen = await db.from("task").select("id").in("id", [outside, TASK.contractorNoCompany]);
      expect(seen.data ?? []).toEqual([]);
      const upd = await db.from("task").update({ status: "hecho" }).eq("id", outside).select("id");
      expect(upd.data ?? []).toHaveLength(0);
      const after = await admin.from("task").select("status").eq("id", outside).single();
      expect(after.data!.status).not.toBe("hecho");
    } finally {
      expect((await admin.from("membership").update({ status: "active" }).eq("id", MEMBER.crmContractor)).error).toBeNull();
      contractorRevoked = false;
    }
  });
});
