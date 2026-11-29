// C4 — Registrar conversación: parser del formulario (puro) y RPC
// public.log_interaction (estilo N4: corre contra el Supabase local del job `db`
// de CI; sin SUPABASE_TEST_* se salta).
import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateLogInteraction } from "@/lib/crm/interaction";
import { addDays, todayIn } from "@/lib/dates";

const UUID = "00000000-0000-0000-0000-000000000211";
const UUID2 = "00000000-0000-0000-0000-000000000221";

describe("parser de «Registrar conversación»", () => {
  it("lo mínimo: contacto y resumen; evidencia por defecto observada", () => {
    expect(validateLogInteraction({ contact_id: UUID, summary: "  Hablamos  " })).toEqual({
      ok: true,
      value: { p_contact: UUID, p_summary: "Hablamos", p_outcome: "", p_evidence: "observed" },
    });
  });

  it("envía solo los opcionales que llegan", () => {
    const v = validateLogInteraction({
      contact_id: UUID,
      summary: "Llamada",
      outcome: "Quiere propuesta",
      evidence_type: "self_reported",
      opportunity_id: UUID2,
      stage: "propuesta",
      complete_task_id: UUID,
      next_title: " Enviar propuesta ",
      next_due: "2026-12-01",
    });
    expect(v).toEqual({
      ok: true,
      value: {
        p_contact: UUID,
        p_summary: "Llamada",
        p_outcome: "Quiere propuesta",
        p_evidence: "self_reported",
        p_opportunity: UUID2,
        p_stage: "propuesta",
        p_complete_task: UUID,
        p_next_title: "Enviar propuesta",
        p_next_due: "2026-12-01",
      },
    });
  });

  it("rechaza datos inválidos", () => {
    expect(validateLogInteraction({ contact_id: "x", summary: "a" }).ok).toBe(false);
    expect(validateLogInteraction({ contact_id: UUID, summary: "   " }).ok).toBe(false);
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", evidence_type: "rumor" }).ok).toBe(false);
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", opportunity_id: "x" }).ok).toBe(false);
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", complete_task_id: "x" }).ok).toBe(false);
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", stage: "otra", opportunity_id: UUID2 }).ok).toBe(
      false,
    );
    expect(validateLogInteraction({ contact_id: UUID, summary: "a".repeat(2001) }).ok).toBe(false);
  });

  it("la etapa exige oportunidad y Perdida exige resultado", () => {
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", stage: "ganada" }).ok).toBe(false);
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", opportunity_id: UUID2, stage: "perdida" }).ok).toBe(
      false,
    );
    expect(
      validateLogInteraction({
        contact_id: UUID,
        summary: "a",
        opportunity_id: UUID2,
        stage: "perdida",
        outcome: "Sin presupuesto",
      }).ok,
    ).toBe(true);
  });

  it("la fecha del siguiente paso es válida y necesita título", () => {
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", next_title: "x", next_due: "2026-02-30" }).ok).toBe(
      false,
    );
    expect(validateLogInteraction({ contact_id: UUID, summary: "a", next_due: "2026-12-01" }).ok).toBe(false);
    const noDate = validateLogInteraction({ contact_id: UUID, summary: "a", next_title: "Llamar" });
    expect(noDate.ok && noDate.value.p_next_due).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------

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
  viewer: "00000000-0000-0000-0000-0000000000a4",
  crmContractor: "00000000-0000-0000-0000-0000000000a5",
} as const;
const CONTACT = {
  assigned: "00000000-0000-0000-0000-000000000211", // empresa 0201 (asignada al contractor)
  other: "00000000-0000-0000-0000-000000000212", // empresa 0202
};
const OPP = { assigned: "00000000-0000-0000-0000-000000000221" }; // contacto 0211, etapa propuesta
const TASK = { otherToday: "00000000-0000-0000-0000-000000000242" }; // contacto 0212

function b64url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function signJwt(sub: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 }));
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const noSession = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function asUser(sub: string): Db {
  return createClient(env.url, env.anonKey, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${signJwt(sub)}` } },
  });
}

describe.skipIf(!hasDb)("C4 log_interaction: RPC atómica bajo RLS", () => {
  let admin: Db;
  const createdTasks: string[] = [];
  const createdInteractions: string[] = [];

  // Filas de conversación y tareas de un contacto, y el estado de sus oportunidades.
  async function snapshot(contactId: string) {
    const [i, t, o] = await Promise.all([
      admin.from("interaction").select("id", { count: "exact", head: true }).eq("contact_id", contactId),
      admin.from("task").select("id, status").eq("contact_id", contactId).order("id"),
      admin.from("opportunity").select("id, stage, lost_reason").eq("contact_id", contactId).order("id"),
    ]);
    return { interactions: i.count, tasks: t.data, opportunities: o.data };
  }

  async function openTask(contactId: string): Promise<string> {
    const { data, error } = await admin
      .from("task")
      .insert({ workspace_id: WS, title: "C4 seguimiento abierto", contact_id: contactId })
      .select("id")
      .single();
    expect(error).toBeNull();
    createdTasks.push(data!.id as string);
    return data!.id as string;
  }

  beforeAll(() => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    if (createdTasks.length) await admin.from("task").delete().in("id", createdTasks);
    if (createdInteractions.length) await admin.from("interaction").delete().in("id", createdInteractions);
  });

  it("1. el owner registra: crea conversación y tarea, y cierra la anterior", async () => {
    const previous = await openTask(CONTACT.assigned);
    const tomorrow = addDays(todayIn("America/Guayaquil"), 1);

    const { data, error } = await asUser(USER.owner).rpc("log_interaction", {
      p_contact: CONTACT.assigned,
      p_summary: "C4 llamada",
      p_outcome: "Acepta revisar la propuesta",
      p_evidence: "self_reported",
      p_opportunity: OPP.assigned,
      p_complete_task: previous,
      p_next_title: "C4 enviar propuesta",
      p_next_due: tomorrow,
    });
    expect(error).toBeNull();
    const ids = data as { interaction_id: string; next_task_id: string; completed_task_id: string };
    createdInteractions.push(ids.interaction_id);
    createdTasks.push(ids.next_task_id);
    expect(ids.completed_task_id).toBe(previous);

    const interaction = await admin
      .from("interaction")
      .select("contact_id, opportunity_id, summary, outcome, evidence_type")
      .eq("id", ids.interaction_id)
      .single();
    expect(interaction.data).toEqual({
      contact_id: CONTACT.assigned,
      opportunity_id: OPP.assigned,
      summary: "C4 llamada",
      outcome: "Acepta revisar la propuesta",
      evidence_type: "self_reported",
    });

    const closed = await admin.from("task").select("status, completed_at").eq("id", previous).single();
    expect(closed.data!.status).toBe("hecho");
    expect(closed.data!.completed_at).not.toBeNull();

    const next = await admin
      .from("task")
      .select("title, status, due_on, contact_id, opportunity_id")
      .eq("id", ids.next_task_id)
      .single();
    expect(next.data).toEqual({
      title: "C4 enviar propuesta",
      status: "pendiente",
      due_on: tomorrow,
      contact_id: CONTACT.assigned,
      opportunity_id: OPP.assigned,
    });
  });

  it("2. el contractor fuera de su empresa recibe error y no se crea nada", async () => {
    const before = await snapshot(CONTACT.other);
    const { error } = await asUser(USER.crmContractor).rpc("log_interaction", {
      p_contact: CONTACT.other,
      p_summary: "C4 intrusa",
      p_outcome: "",
      p_evidence: "observed",
      p_complete_task: TASK.otherToday,
      p_next_title: "C4 no debe existir",
    });
    expect(error).not.toBeNull();
    expect(await snapshot(CONTACT.other)).toEqual(before);
  });

  it("3. el viewer recibe error y no se crea nada", async () => {
    const before = await snapshot(CONTACT.assigned);
    const { error } = await asUser(USER.viewer).rpc("log_interaction", {
      p_contact: CONTACT.assigned,
      p_summary: "C4 viewer",
      p_outcome: "",
      p_evidence: "observed",
      p_next_title: "C4 no debe existir",
    });
    expect(error).not.toBeNull();
    expect(await snapshot(CONTACT.assigned)).toEqual(before);
  });

  it("4. una tarea de otro contacto en p_complete_task falla y no deja nada a medias", async () => {
    const before = await snapshot(CONTACT.assigned);
    const otherBefore = await snapshot(CONTACT.other);
    const { error } = await asUser(USER.owner).rpc("log_interaction", {
      p_contact: CONTACT.assigned,
      p_summary: "C4 tarea ajena",
      p_outcome: "",
      p_evidence: "observed",
      p_complete_task: TASK.otherToday,
      p_next_title: "C4 no debe existir",
    });
    expect(error).not.toBeNull();
    expect(await snapshot(CONTACT.assigned)).toEqual(before);
    expect(await snapshot(CONTACT.other)).toEqual(otherBefore);
  });

  it("5. Perdida sin resultado falla y la oportunidad no cambia", async () => {
    const before = await snapshot(CONTACT.assigned);
    const { error } = await asUser(USER.owner).rpc("log_interaction", {
      p_contact: CONTACT.assigned,
      p_summary: "C4 perdida",
      p_outcome: "   ",
      p_evidence: "observed",
      p_opportunity: OPP.assigned,
      p_stage: "perdida",
    });
    expect(error).not.toBeNull();
    expect(await snapshot(CONTACT.assigned)).toEqual(before);
  });

  it("6. una oportunidad de otro contacto falla", async () => {
    const before = await snapshot(CONTACT.other);
    const { error } = await asUser(USER.owner).rpc("log_interaction", {
      p_contact: CONTACT.other,
      p_summary: "C4 oportunidad ajena",
      p_outcome: "",
      p_evidence: "observed",
      p_opportunity: OPP.assigned,
    });
    expect(error).not.toBeNull();
    expect(await snapshot(CONTACT.other)).toEqual(before);
  });

  it("7. anon no puede ejecutar la RPC", async () => {
    const anon = createClient(env.url, env.anonKey, { auth: noSession });
    const { error } = await anon.rpc("log_interaction", {
      p_contact: CONTACT.assigned,
      p_summary: "C4 anon",
      p_outcome: "",
      p_evidence: "observed",
    });
    expect(error).not.toBeNull();
  });
});
