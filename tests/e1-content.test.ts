// E1 — Piezas de contenido. Unitarias (contador y zona horaria) siempre; las de
// base de datos al estilo N4 (JWT firmados contra el Supabase local del job `db`
// de CI; sin SUPABASE_TEST_* se saltan). Usa un workspace propio.
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  charCount,
  contentActions,
  counterFor,
  counterLabel,
  validateContent,
  validateContentCompany,
  validatePublishedUrl,
} from "@/lib/content/validation";
import { safeTimezone, utcToZoned, zonedDayBounds, zonedToUtc } from "@/lib/content/time";

// ---------------------------------------------------------------------------
// Unitarias
// ---------------------------------------------------------------------------

describe("contador de caracteres", () => {
  it("cuenta puntos de código, no unidades UTF-16", () => {
    expect(charCount("hola")).toBe(4);
    expect(charCount("año 🚀")).toBe(5);
    expect(charCount("")).toBe(0);
  });

  it("LinkedIn admite 3000 y avisa al pasarse", () => {
    expect(counterFor("a".repeat(3000), "linkedin")).toEqual({ count: 3000, limit: 3000, remaining: 0, over: false });
    expect(counterFor("a".repeat(3001), "linkedin").over).toBe(true);
    expect(counterLabel(counterFor("abc", "linkedin"))).toBe("3 / 3000");
    expect(counterLabel(counterFor("abc", "newsletter"))).toBe("3 caracteres");
    expect(counterFor("a".repeat(9000), "newsletter").over).toBe(false);
  });

  it("validateContent rechaza un texto de LinkedIn de más de 3000", () => {
    const base = { title: "Post", channel: "linkedin", status: "borrador" };
    expect(validateContent({ ...base, body: "a".repeat(3000) }, "America/Guayaquil").ok).toBe(true);
    expect(validateContent({ ...base, body: "a".repeat(3001) }, "America/Guayaquil").ok).toBe(false);
  });
});

describe("zona horaria", () => {
  it("09:00 en Guayaquil (UTC-5) son las 14:00Z", () => {
    expect(zonedToUtc("2026-12-01", "09:00", "America/Guayaquil").toISOString()).toBe("2026-12-01T14:00:00.000Z");
    expect(utcToZoned("2026-12-01T14:00:00Z", "America/Guayaquil")).toEqual({ date: "2026-12-01", time: "09:00" });
  });

  it("cruza el día: 21:00 en Guayaquil es el día siguiente en UTC y vuelve igual", () => {
    const utc = zonedToUtc("2026-11-30", "21:00", "America/Guayaquil");
    expect(utc.toISOString()).toBe("2026-12-01T02:00:00.000Z");
    expect(utcToZoned(utc, "America/Guayaquil")).toEqual({ date: "2026-11-30", time: "21:00" });
  });

  it("respeta el horario de verano (Nueva York, Madrid)", () => {
    expect(zonedToUtc("2026-07-01", "09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z");
    expect(zonedToUtc("2026-01-15", "09:00", "America/New_York").toISOString()).toBe("2026-01-15T14:00:00.000Z");
    // Justo después del salto de marzo (8 mar 2026, 02:00 → 03:00).
    expect(zonedToUtc("2026-03-08", "03:30", "America/New_York").toISOString()).toBe("2026-03-08T07:30:00.000Z");
    // Hora inexistente: la posterior al salto.
    expect(zonedToUtc("2026-03-08", "02:30", "America/New_York").toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(zonedToUtc("2026-08-10", "18:00", "Europe/Madrid").toISOString()).toBe("2026-08-10T16:00:00.000Z");
  });

  it("límites de días locales para consultar el calendario", () => {
    expect(zonedDayBounds("2026-12-01", "2026-12-07", "America/Guayaquil")).toEqual({
      start: "2026-12-01T05:00:00.000Z",
      end: "2026-12-08T05:00:00.000Z",
    });
  });

  it("zona no válida: usa la de por defecto", () => {
    expect(safeTimezone("Marte/Olympus")).toBe("America/Guayaquil");
    expect(safeTimezone(null)).toBe("America/Guayaquil");
  });

  it("validateContent guarda la hora local como instante UTC", () => {
    const v = validateContent(
      { title: "Post", body: "Hola", channel: "linkedin", planned_date: "2026-12-01", planned_time: "09:30" },
      "America/Guayaquil",
    );
    expect(v.ok && v.value.planned_for).toBe("2026-12-01T14:30:00.000Z");
    expect(v.ok && v.value.timezone).toBe("America/Guayaquil");
    expect(v.ok && v.value.status).toBe("idea");
    expect(validateContent({ title: "P", channel: "linkedin", planned_date: "2026-02-30" }, null).ok).toBe(false);
    expect(
      validateContent({ title: "P", channel: "linkedin", planned_date: "2026-12-01", planned_time: "25:00" }, null).ok,
    ).toBe(false);
  });
});

describe("validación de piezas", () => {
  it("no deja elegir aprobado ni publicado en el editor", () => {
    expect(validateContent({ title: "P", channel: "linkedin", status: "aprobado" }, null).ok).toBe(false);
    expect(validateContent({ title: "P", channel: "linkedin", status: "publicado" }, null).ok).toBe(false);
    expect(validateContent({ title: "", channel: "linkedin" }, null).ok).toBe(false);
    expect(validateContent({ title: "P", channel: "myspace" }, null).ok).toBe(false);
  });

  it("URL de publicación: obligatoria y http(s)", () => {
    expect(validatePublishedUrl("").ok).toBe(false);
    expect(validatePublishedUrl("javascript:alert(1)").ok).toBe(false);
    expect(validatePublishedUrl("linkedin.com/post/1").ok).toBe(false);
    expect(validatePublishedUrl("https://www.linkedin.com/feed/update/1").ok).toBe(true);
  });

  it("empresa opcional y uuid", () => {
    expect(validateContentCompany({ company_id: "" })).toEqual({ ok: true, value: null });
    expect(validateContentCompany({ company_id: "x" }).ok).toBe(false);
  });

  it("acciones según estado y rol", () => {
    expect(contentActions("revision", { canWrite: true, canApprove: false }).approve).toBe(false);
    expect(contentActions("revision", { canWrite: true, canApprove: true }).approve).toBe(true);
    expect(contentActions("aprobado", { canWrite: true, canApprove: false }).markPublished).toBe(true);
    expect(contentActions("borrador", { canWrite: true, canApprove: true }).markPublished).toBe(false);
    expect(contentActions("publicado", { canWrite: true, canApprove: true }).edit).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Base de datos
// ---------------------------------------------------------------------------

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

type Db = SupabaseClient;

function signJwt(sub: string, extra: Record<string, unknown> = {}): string {
  const b64url = (s: string) => Buffer.from(s).toString("base64url");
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

type Who = "owner" | "employee" | "delegate" | "contractor" | "viewer";
const WHO: Who[] = ["owner", "employee", "delegate", "contractor", "viewer"];
const ROLE: Record<Who, string> = {
  owner: "owner",
  employee: "employee",
  delegate: "employee",
  contractor: "contractor",
  viewer: "viewer",
};

describe.skipIf(!hasDb)("E1 piezas de contenido (base de datos)", () => {
  let admin: Db;
  const ws = randomUUID();
  const users = {} as Record<Who, string>;
  const members = Object.fromEntries(WHO.map((k) => [k, randomUUID()])) as Record<Who, string>;
  const company = { assigned: randomUUID(), other: randomUUID() };
  const agentGrant = randomUUID();
  const createdUsers: string[] = [];

  async function newUser(prefix: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({
      email: `${prefix}-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return data.user.id;
  }

  async function newPiece(db: Db, extra: Record<string, unknown> = {}): Promise<string> {
    const { data, error } = await db
      .from("content_piece")
      .insert({ workspace_id: ws, title: "Post de prueba", body: "Texto del post", status: "borrador", ...extra })
      .select("id")
      .single();
    expect(error).toBeNull();
    return data!.id as string;
  }

  async function statusOf(id: string) {
    const { data } = await admin.from("content_piece").select("status, approved_by, approved_at").eq("id", id).single();
    return data!;
  }

  beforeAll(async () => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
    for (const k of WHO) users[k] = await newUser(`e1-${k}`);
    expect(
      (await admin.from("workspace").insert({ id: ws, name: "E1 temporal", created_by: users.owner })).error,
    ).toBeNull();
    expect(
      (
        await admin.from("membership").insert(
          WHO.map((k) => ({ id: members[k], workspace_id: ws, user_id: users[k], role: ROLE[k], status: "active" })),
        )
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("company").insert([
          { id: company.assigned, workspace_id: ws, name: "E1 asignada" },
          { id: company.other, workspace_id: ws, name: "E1 reservada" },
        ])
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("access_grant").insert(
          (["contractor", "viewer"] as const).map((k) => ({
            workspace_id: ws,
            membership_id: members[k],
            resource_type: "client",
            resource_id: company.assigned,
            granted_by: users.owner,
          })),
        )
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("approval_delegation").insert({
          workspace_id: ws,
          delegate_membership_id: members.delegate,
          proposal_type: "content",
          granted_by: users.owner,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await admin.from("agent_grant").insert({
          id: agentGrant,
          workspace_id: ws,
          on_behalf_of: members.owner,
          name: "E1 agente del dueño",
          scopes: ["read", "propose", "approve"],
          created_by: users.owner,
        })
      ).error,
    ).toBeNull();
  });

  afterAll(async () => {
    if (!admin) return;
    // La cascada del workspace borra piezas, empresas y auditoría.
    await admin.from("workspace").delete().eq("id", ws);
    for (const u of createdUsers) await admin.auth.admin.deleteUser(u);
  });

  it("1. UPDATE directo a aprobado falla (y crear ya aprobada también)", async () => {
    const owner = asUser(users.owner);
    const id = await newPiece(owner);
    expect((await owner.from("content_piece").update({ status: "aprobado" }).eq("id", id)).error?.code).toBe("42501");
    const withDate = await owner
      .from("content_piece")
      .update({ status: "aprobado", approved_at: new Date().toISOString(), approved_by: users.owner })
      .eq("id", id);
    expect(withDate.error?.code).toBe("42501");
    const created = await owner
      .from("content_piece")
      .insert({ workspace_id: ws, title: "Ya aprobada", status: "aprobado", approved_at: new Date().toISOString() });
    expect(created.error?.code).toBe("42501");
    // Tampoco se salta la aprobación marcándola publicada.
    const published = await owner
      .from("content_piece")
      .update({ status: "publicado", published_url: "https://example.test/p/1" })
      .eq("id", id);
    expect(published.error?.code).toBe("42501");
    expect((await statusOf(id)).status).toBe("borrador");
  });

  it("2. aprueban el owner y el employee delegado; el contractor, el employee sin delegación y el agente no", async () => {
    const owner = asUser(users.owner);
    const a = await newPiece(owner);
    expect((await asUser(users.employee).rpc("approve_content_piece", { p_piece: a })).error?.code).toBe("42501");
    expect((await asUser(users.viewer).rpc("approve_content_piece", { p_piece: a })).error?.code).toBe("42501");
    const byAgent = await asUser(users.owner, { agent_grant_id: agentGrant }).rpc("approve_content_piece", {
      p_piece: a,
    });
    expect(byAgent.error?.code).toBe("42501");

    const ok = await owner.rpc("approve_content_piece", { p_piece: a });
    expect(ok.error).toBeNull();
    expect(ok.data).toBe("aprobado");
    const s = await statusOf(a);
    expect(s.status).toBe("aprobado");
    expect(s.approved_by).toBe(users.owner);
    const audit = await admin
      .from("audit_event")
      .select("action, actor_user_id")
      .eq("target_id", a)
      .eq("action", "content.approve");
    expect(audit.data).toEqual([{ action: "content.approve", actor_user_id: users.owner }]);
    // Ya aprobada: no se aprueba otra vez.
    expect((await owner.rpc("approve_content_piece", { p_piece: a })).error?.code).toBe("55000");

    const b = await newPiece(owner, { status: "revision" });
    expect((await asUser(users.delegate).rpc("approve_content_piece", { p_piece: b })).error).toBeNull();
    expect((await statusOf(b)).approved_by).toBe(users.delegate);

    // El contractor no aprueba ni una pieza suya en su alcance.
    const contractor = asUser(users.contractor);
    const c = await newPiece(contractor, { company_id: company.assigned, status: "revision" });
    expect((await contractor.rpc("approve_content_piece", { p_piece: c })).error?.code).toBe("42501");
    expect((await contractor.from("content_piece").update({ status: "aprobado" }).eq("id", c)).error?.code).toBe(
      "42501",
    );
    expect((await statusOf(c)).status).toBe("revision");

    // Un miembro de otro workspace no la encuentra.
    const outsider = await newUser("e1-outsider");
    expect((await asUser(outsider).rpc("approve_content_piece", { p_piece: c })).error?.code).toBe("P0002");
  });

  it("3. publicado sin URL falla; con URL desde aprobado sí", async () => {
    const owner = asUser(users.owner);
    const id = await newPiece(owner);
    expect((await owner.rpc("approve_content_piece", { p_piece: id })).error).toBeNull();
    expect((await owner.from("content_piece").update({ status: "publicado" }).eq("id", id)).error?.code).toBe("23514");
    const badUrl = await owner
      .from("content_piece")
      .update({ status: "publicado", published_url: "javascript:alert(1)" })
      .eq("id", id);
    expect(badUrl.error?.code).toBe("23514");
    // También con service role: es un check de la tabla.
    expect((await admin.from("content_piece").update({ status: "publicado" }).eq("id", id)).error?.code).toBe("23514");

    const ok = await owner
      .from("content_piece")
      .update({ status: "publicado", published_url: "https://www.linkedin.com/feed/update/1" })
      .eq("id", id)
      .select("status, published_at, approved_at")
      .single();
    expect(ok.error).toBeNull();
    expect(ok.data!.status).toBe("publicado");
    expect(ok.data!.published_at).not.toBeNull();
    expect(ok.data!.approved_at).not.toBeNull();
  });

  it("4. editar el cuerpo de una pieza aprobada la pasa a revisión", async () => {
    const owner = asUser(users.owner);
    const id = await newPiece(owner);
    expect((await owner.rpc("approve_content_piece", { p_piece: id })).error).toBeNull();

    // Cambiar solo la fecha planificada no la saca de aprobado.
    const planned = await owner
      .from("content_piece")
      .update({ planned_for: "2026-12-01T14:00:00Z" })
      .eq("id", id)
      .select("status")
      .single();
    expect(planned.data!.status).toBe("aprobado");

    const edited = await owner
      .from("content_piece")
      .update({ body: "Texto cambiado" })
      .eq("id", id)
      .select("status, approved_at, approved_by")
      .single();
    expect(edited.error).toBeNull();
    expect(edited.data).toEqual({ status: "revision", approved_at: null, approved_by: null });

    // Ni cambiando el texto y marcándola publicada en la misma escritura.
    expect((await owner.rpc("approve_content_piece", { p_piece: id })).error).toBeNull();
    await owner
      .from("content_piece")
      .update({ body: "Otro cambio", status: "publicado", published_url: "https://example.test/p/2" })
      .eq("id", id);
    expect((await statusOf(id)).status).toBe("revision");
  });

  it("5. alcance del contractor y del viewer; el agente solo lee", async () => {
    const owner = asUser(users.owner);
    const inScope = await newPiece(owner, { company_id: company.assigned });
    const outScope = await newPiece(owner, { company_id: company.other });
    const noCompany = await newPiece(owner);

    const contractor = asUser(users.contractor);
    const seen = await contractor.from("content_piece").select("id").eq("workspace_id", ws);
    expect(seen.error).toBeNull();
    const seenIds = seen.data!.map((r) => r.id);
    expect(seenIds).toContain(inScope);
    expect(seenIds).not.toContain(outScope);
    expect(seenIds).not.toContain(noCompany);

    // Crea y edita en su alcance; fuera no.
    await newPiece(contractor, { company_id: company.assigned });
    const outsideInsert = await contractor
      .from("content_piece")
      .insert({ workspace_id: ws, title: "Fuera", company_id: company.other });
    expect(outsideInsert.error?.code).toBe("42501");
    const noCompanyInsert = await contractor.from("content_piece").insert({ workspace_id: ws, title: "Sin empresa" });
    expect(noCompanyInsert.error?.code).toBe("42501");
    const upd = await contractor.from("content_piece").update({ title: "Editada" }).eq("id", inScope).select("id");
    expect(upd.data).toHaveLength(1);
    const updOut = await contractor.from("content_piece").update({ title: "No" }).eq("id", outScope).select("id");
    expect(updOut.data ?? []).toHaveLength(0);
    // No la mueve a una empresa fuera de su alcance.
    const move = await contractor.from("content_piece").update({ company_id: company.other }).eq("id", inScope);
    expect(move.error?.code).toBe("42501");

    // Viewer: lee su alcance, no escribe.
    const viewer = asUser(users.viewer);
    const vSeen = (await viewer.from("content_piece").select("id").eq("workspace_id", ws)).data!.map((r) => r.id);
    expect(vSeen).toContain(inScope);
    expect(vSeen).not.toContain(outScope);
    expect(vSeen).not.toContain(noCompany);
    const vIns = await viewer
      .from("content_piece")
      .insert({ workspace_id: ws, title: "V", company_id: company.assigned });
    expect(vIns.error?.code).toBe("42501");
    const vUpd = await viewer.from("content_piece").update({ title: "V" }).eq("id", inScope).select("id");
    expect(vUpd.data ?? []).toHaveLength(0);

    // Agente: lee, no escribe.
    const agent = asUser(users.owner, { agent_grant_id: agentGrant });
    expect((await agent.from("content_piece").select("id").eq("id", noCompany)).data).toHaveLength(1);
    const aUpd = await agent.from("content_piece").update({ title: "Del agente" }).eq("id", noCompany).select("id");
    expect(aUpd.data ?? []).toHaveLength(0);
    const aIns = await agent.from("content_piece").insert({ workspace_id: ws, title: "Del agente" });
    expect(aIns.error?.code).toBe("42501");

    // Employee: todo el espacio.
    const eSeen = (await asUser(users.employee).from("content_piece").select("id").eq("workspace_id", ws)).data!.map(
      (r) => r.id,
    );
    expect(eSeen).toEqual(expect.arrayContaining([inScope, outScope, noCompany]));

    // Auditoría de escritura.
    const audit = await admin.from("audit_event").select("action").eq("target_id", inScope);
    expect(audit.data!.map((r) => r.action)).toEqual(
      expect.arrayContaining(["crm.content_piece.insert", "crm.content_piece.update"]),
    );
  });
});
