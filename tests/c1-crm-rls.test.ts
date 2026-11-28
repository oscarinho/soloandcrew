// C1 — RLS del CRM (company, contact, opportunity, interaction). Estilo N4:
// corre contra el Supabase local del job `db` de CI; sin SUPABASE_TEST_* se salta.
// Cliente sin tipos generados: lib/supabase/types.ts lo regenera CI con las tablas nuevas.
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
const MEMBER = {
  owner: "00000000-0000-0000-0000-0000000000c1",
  employee: "00000000-0000-0000-0000-0000000000c2",
} as const;
const AGENT_EMPLOYEE_READ = "00000000-0000-0000-0000-0000000000e2";
const COMPANY = { assigned: "00000000-0000-0000-0000-000000000201", other: "00000000-0000-0000-0000-000000000202" };
const CONTACT = {
  assigned: "00000000-0000-0000-0000-000000000211",
  other: "00000000-0000-0000-0000-000000000212",
  noCompany: "00000000-0000-0000-0000-000000000213",
};
const OPP = { assigned: "00000000-0000-0000-0000-000000000221", other: "00000000-0000-0000-0000-000000000222" };
const INTERACTION = "00000000-0000-0000-0000-000000000231";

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

const CRM_TABLES = ["company", "contact", "opportunity", "interaction"] as const;

function ids(rows: { id: string }[] | null): string[] {
  return (rows ?? []).map((r) => r.id).sort();
}

describe.skipIf(!hasDb)("C1 CRM: RLS por rol y por cliente", () => {
  let admin: Db;
  const createdUsers: string[] = [];
  const createdWorkspaces: string[] = [];
  const createdMemberships: string[] = [];
  const created: Record<(typeof CRM_TABLES)[number], string[]> = {
    company: [],
    contact: [],
    opportunity: [],
    interaction: [],
  };
  let other: { ws: string; owner: string; company: string } | null = null;

  async function otherWorkspace() {
    if (other) return other;
    const { data, error } = await admin.auth.admin.createUser({
      email: `c1-otro-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    const owner = data.user.id;
    createdUsers.push(owner);
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "C1 otro", created_by: owner })).error).toBeNull();
    createdWorkspaces.push(ws);
    const mid = randomUUID();
    expect(
      (await admin.from("membership").insert({ id: mid, workspace_id: ws, user_id: owner, role: "owner", status: "active" }))
        .error,
    ).toBeNull();
    createdMemberships.push(mid);
    const company = randomUUID();
    expect((await admin.from("company").insert({ id: company, workspace_id: ws, name: "Empresa ajena" })).error).toBeNull();
    created.company.push(company);
    other = { ws, owner, company };
    return other;
  }

  beforeAll(() => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    // Orden inverso a las FK (NO ACTION). audit_event conserva lo del workspace del seed.
    for (const table of ["interaction", "opportunity", "contact", "company"] as const) {
      if (created[table].length) await admin.from(table).delete().in("id", created[table]);
    }
    if (createdWorkspaces.length) await admin.from("workspace").delete().in("id", createdWorkspaces);
    if (createdMemberships.length) await admin.from("membership").delete().in("id", createdMemberships);
    for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  });

  it("1. owner y employee: CRUD completo", async () => {
    for (const sub of [USER.owner, USER.employee]) {
      const db = asUser(sub);

      const company = await db.from("company").insert({ workspace_id: WS, name: "C1 empresa" }).select("id").single();
      expect(company.error).toBeNull();
      const companyId = company.data!.id as string;
      created.company.push(companyId);

      const contact = await db
        .from("contact")
        .insert({ workspace_id: WS, company_id: companyId, full_name: "C1 contacto", email: "c1@example.test" })
        .select("id")
        .single();
      expect(contact.error).toBeNull();
      const contactId = contact.data!.id as string;
      created.contact.push(contactId);

      // Solo contact_id: el trigger copia la empresa del contacto.
      const opp = await db
        .from("opportunity")
        .insert({ workspace_id: WS, contact_id: contactId, title: "C1 oportunidad", amount: 100, currency: "USD" })
        .select("id, company_id, stage, closed_at")
        .single();
      expect(opp.error).toBeNull();
      expect(opp.data).toMatchObject({ company_id: companyId, stage: "contacto", closed_at: null });
      const oppId = opp.data!.id as string;
      created.opportunity.push(oppId);

      const inter = await db
        .from("interaction")
        .insert({ workspace_id: WS, contact_id: contactId, opportunity_id: oppId, channel: "email", summary: "C1 charla" })
        .select("id, evidence_type")
        .single();
      expect(inter.error).toBeNull();
      expect(inter.data!.evidence_type).toBe("observed");
      const interId = inter.data!.id as string;
      created.interaction.push(interId);

      const read = await db.from("company").select("id").eq("id", companyId);
      expect(ids(read.data)).toEqual([companyId]);

      expect((await db.from("company").update({ notes: "editada" }).eq("id", companyId).select("id")).data).toHaveLength(1);
      expect((await db.from("contact").update({ phone: "099" }).eq("id", contactId).select("id")).data).toHaveLength(1);
      const won = await db.from("opportunity").update({ stage: "ganada" }).eq("id", oppId).select("closed_at");
      expect(won.error).toBeNull();
      expect(won.data?.[0]?.closed_at).not.toBeNull();
      expect((await db.from("interaction").update({ outcome: "ok" }).eq("id", interId).select("id")).data).toHaveLength(1);

      for (const [table, id] of [
        ["interaction", interId],
        ["opportunity", oppId],
        ["contact", contactId],
        ["company", companyId],
      ] as const) {
        const del = await db.from(table).delete().eq("id", id).select("id");
        expect(del.error).toBeNull();
        expect(ids(del.data)).toEqual([id]);
      }
    }
  });

  it("2. contractor: solo la empresa 0201; no crea empresas y sí contactos en 0201", async () => {
    const db = asUser(USER.crmContractor);

    expect(ids((await db.from("company").select("id").in("id", Object.values(COMPANY))).data)).toEqual([COMPANY.assigned]);
    expect(ids((await db.from("contact").select("id").in("id", Object.values(CONTACT))).data)).toEqual([CONTACT.assigned]);
    expect(ids((await db.from("opportunity").select("id").in("id", Object.values(OPP))).data)).toEqual([OPP.assigned]);
    expect(ids((await db.from("interaction").select("id").eq("id", INTERACTION)).data)).toEqual([INTERACTION]);

    const newCompany = await db.from("company").insert({ workspace_id: WS, name: "C1 no permitida" });
    expect(newCompany.error?.code).toBe("42501");

    const contact = await db
      .from("contact")
      .insert({ workspace_id: WS, company_id: COMPANY.assigned, full_name: "C1 del contractor" })
      .select("id")
      .single();
    expect(contact.error).toBeNull();
    created.contact.push(contact.data!.id as string);

    for (const companyId of [COMPANY.other, null]) {
      const outside = await db.from("contact").insert({ workspace_id: WS, company_id: companyId, full_name: "C1 fuera" });
      expect(outside.error?.code).toBe("42501");
    }

    // Edita la empresa asignada; la otra no existe para él.
    const before = (await admin.from("company").select("notes").eq("id", COMPANY.assigned).single()).data;
    try {
      const upd = await db.from("company").update({ notes: "C1 contractor" }).eq("id", COMPANY.assigned).select("id");
      expect(ids(upd.data)).toEqual([COMPANY.assigned]);
    } finally {
      await admin.from("company").update({ notes: before?.notes ?? null }).eq("id", COMPANY.assigned);
    }
    const updOther = await db.from("company").update({ notes: "C1 hack" }).eq("id", COMPANY.other).select("id");
    expect(updOther.data ?? []).toEqual([]);

    // Mover su contacto a una empresa no asignada choca con el WITH CHECK.
    const move = await db.from("contact").update({ company_id: COMPANY.other }).eq("id", contact.data!.id);
    expect(move.error).not.toBeNull();

    // No borra.
    const del = await db.from("contact").delete().eq("id", contact.data!.id).select("id");
    expect(del.data ?? []).toEqual([]);
  });

  it("3. viewer: lee su alcance y no inserta ni actualiza", async () => {
    const db = asUser(USER.viewer);
    expect(ids((await db.from("company").select("id").in("id", Object.values(COMPANY))).data)).toEqual([COMPANY.assigned]);

    const ins = await db.from("contact").insert({ workspace_id: WS, company_id: COMPANY.assigned, full_name: "C1 viewer" });
    expect(ins.error?.code).toBe("42501");
    const insCompany = await db.from("company").insert({ workspace_id: WS, name: "C1 viewer" });
    expect(insCompany.error?.code).toBe("42501");

    // UPDATE: la política USING lo deja sin filas que tocar (PostgREST no da error, no cambia nada).
    const before = (await admin.from("company").select("name, notes").eq("id", COMPANY.assigned).single()).data;
    const upd = await db.from("company").update({ name: "C1 viewer" }).eq("id", COMPANY.assigned).select("id");
    expect(upd.data ?? []).toEqual([]);
    expect((await admin.from("company").select("name, notes").eq("id", COMPANY.assigned).single()).data).toEqual(before);
  });

  it("4. un agente sin scope read no ve nada; con read ve pero no escribe", async () => {
    const grantId = randomUUID();
    const { error } = await admin.from("agent_grant").insert({
      id: grantId,
      workspace_id: WS,
      on_behalf_of: MEMBER.employee,
      name: "C1 sin read",
      scopes: ["propose"],
      created_by: USER.employee,
    });
    expect(error).toBeNull();

    const blind = asUser(USER.employee, grantId);
    for (const table of CRM_TABLES) {
      const r = await blind.from(table).select("id").eq("workspace_id", WS);
      expect(r.error).toBeNull();
      expect(r.data).toEqual([]);
    }

    const reader = asUser(USER.employee, AGENT_EMPLOYEE_READ);
    expect(((await reader.from("company").select("id").eq("workspace_id", WS)).data ?? []).length).toBeGreaterThan(0);
    const ins = await reader.from("company").insert({ workspace_id: WS, name: "C1 agente" });
    expect(ins.error?.code).toBe("42501");
    const upd = await reader.from("company").update({ name: "C1 agente" }).eq("id", COMPANY.assigned).select("id");
    expect(upd.data ?? []).toEqual([]);
  });

  it("5. un usuario de otro workspace no ve nada y nadie del seed ve lo suyo", async () => {
    const o = await otherWorkspace();
    const outsider = asUser(o.owner);
    for (const table of CRM_TABLES) {
      const r = await outsider.from(table).select("id").eq("workspace_id", WS);
      expect(r.error).toBeNull();
      expect(r.data).toEqual([]);
    }
    for (const sub of Object.values(USER)) {
      const r = await asUser(sub).from("company").select("id").eq("id", o.company);
      expect(r.data).toEqual([]);
    }
    // Tampoco escribe en el workspace ajeno.
    const ins = await outsider.from("company").insert({ workspace_id: WS, name: "C1 intruso" });
    expect(ins.error?.code).toBe("42501");
  });

  it("6. la FK compuesta impide enlazar un contacto con una empresa de otro workspace", async () => {
    const o = await otherWorkspace();
    const res = await admin.from("contact").insert({ workspace_id: WS, company_id: o.company, full_name: "C1 cruzado" });
    expect(res.error?.code).toBe("23503");
  });

  it("7. perdida sin lost_reason falla", async () => {
    const db = asUser(USER.owner);
    const res = await db
      .from("opportunity")
      .insert({ workspace_id: WS, company_id: COMPANY.other, title: "C1 perdida", stage: "perdida" });
    expect(res.error?.code).toBe("23514");

    const ok = await db
      .from("opportunity")
      .insert({ workspace_id: WS, company_id: COMPANY.other, title: "C1 perdida", stage: "perdida", lost_reason: "Precio" })
      .select("id, closed_at")
      .single();
    expect(ok.error).toBeNull();
    expect(ok.data!.closed_at).not.toBeNull();
    created.opportunity.push(ok.data!.id as string);
  });

  it("8. cada escritura deja audit_event con persona, miembro y hora", async () => {
    const db = asUser(USER.owner);
    const ins = await db.from("company").insert({ workspace_id: WS, name: "C1 auditada" }).select("id").single();
    expect(ins.error).toBeNull();
    const id = ins.data!.id as string;
    created.company.push(id);
    expect((await db.from("company").update({ notes: "x" }).eq("id", id)).error).toBeNull();
    expect((await db.from("company").delete().eq("id", id)).error).toBeNull();

    const { data, error } = await admin
      .from("audit_event")
      .select("action, actor_type, actor_user_id, membership_id, target_table, created_at")
      .eq("target_id", id)
      .order("id");
    expect(error).toBeNull();
    expect(data?.map((e) => e.action)).toEqual(["crm.company.insert", "crm.company.update", "crm.company.delete"]);
    for (const e of data ?? []) {
      expect(e).toMatchObject({ actor_type: "person", actor_user_id: USER.owner, membership_id: MEMBER.owner, target_table: "company" });
      expect(e.created_at).toBeTruthy();
    }
  });

  it("9. el owner borra un workspace de prueba con datos de CRM", async () => {
    const db = asUser(USER.owner);
    const rpc = await db.rpc("create_workspace", { p_name: "C1 para borrar" });
    expect(rpc.error).toBeNull();
    const ws = rpc.data as string;
    createdWorkspaces.push(ws);

    const company = await db.from("company").insert({ workspace_id: ws, name: "C1 temporal" }).select("id").single();
    expect(company.error).toBeNull();
    const contact = await db
      .from("contact")
      .insert({ workspace_id: ws, company_id: company.data!.id, full_name: "C1 temporal" })
      .select("id")
      .single();
    expect(contact.error).toBeNull();
    const opp = await db
      .from("opportunity")
      .insert({ workspace_id: ws, contact_id: contact.data!.id, title: "C1 temporal" })
      .select("id")
      .single();
    expect(opp.error).toBeNull();
    const inter = await db
      .from("interaction")
      .insert({ workspace_id: ws, contact_id: contact.data!.id, opportunity_id: opp.data!.id, summary: "C1 temporal" });
    expect(inter.error).toBeNull();

    const del = await db.from("workspace").delete().eq("id", ws).select("id");
    expect(del.error).toBeNull();
    expect(ids(del.data)).toEqual([ws]);

    for (const table of [...CRM_TABLES, "audit_event"]) {
      const left = await admin.from(table).select("id").eq("workspace_id", ws);
      expect(left.data).toEqual([]);
    }
  });
});
