// I1 — Importar contactos: mapeo, duplicados y clave del lote (puros), y la RPC
// public.import_contacts (estilo N4: corre contra el Supabase local del job `db`
// de CI; sin SUPABASE_TEST_* se salta).
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import {
  batchKey,
  buildImportRows,
  canonicalBatch,
  classifyRows,
  guessMapping,
  parseMapping,
  type ImportResult,
  type ImportRow,
} from "@/lib/crm/import";

function table(csv: string) {
  const r = parseCsv(csv);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

const row = (full_name: string, extra: Partial<ImportRow> = {}): ImportRow => ({
  full_name,
  email: null,
  phone: null,
  company: null,
  source: null,
  notes: null,
  ...extra,
});

describe("mapeo de columnas", () => {
  it("adivina por cabeceras de Notion o en español, sin acentos ni mayúsculas", () => {
    expect(guessMapping(["Name", "Email", "Teléfono", "Compañía", "Origen", "Notes", "Otra"])).toEqual({
      full_name: 0,
      email: 1,
      phone: 2,
      company: 3,
      source: 4,
      notes: 5,
    });
    expect(guessMapping(["x", "y"])).toEqual({
      full_name: null,
      email: null,
      phone: null,
      company: null,
      source: null,
      notes: null,
    });
  });

  it("valida el formulario: nombre obligatorio, índices válidos y sin repetir", () => {
    expect(parseMapping({ map_full_name: "1", map_email: "0", map_phone: "" }, 2)).toEqual({
      ok: true,
      value: { full_name: 1, email: 0, phone: null, company: null, source: null, notes: null },
    });
    expect(parseMapping({ map_email: "0" }, 2).ok).toBe(false);
    expect(parseMapping({ map_full_name: "2" }, 2).ok).toBe(false);
    expect(parseMapping({ map_full_name: "-1" }, 2).ok).toBe(false);
    expect(parseMapping({ map_full_name: "0", map_email: "0" }, 2).ok).toBe(false);
  });
});

describe("filas a importar", () => {
  const mapping = { full_name: 0, email: 1, phone: null, company: 2, source: null, notes: 3 };

  it("normaliza espacios y correo, y descarta filas inválidas con su número de fila", () => {
    const t = table(
      'nombre,correo,empresa,notas\n  Ana   Pérez ,ANA@X.TEST, Acme  S.A. ,"a\nb"\n,sin@nombre.test,,\n,,,\nBruno,no-es-correo,,\n',
    );
    expect(buildImportRows(t, mapping)).toEqual({
      rows: [row("Ana Pérez", { email: "ana@x.test", company: "Acme S.A.", notes: "a\nb" })],
      skipped: [
        { line: 3, error: "Sin nombre." },
        { line: 5, error: "Correo no válido." },
      ],
    });
  });

  it("descarta campos demasiado largos", () => {
    const t = table(`nombre,correo,empresa,notas\n${"x".repeat(161)},,,\n`);
    expect(buildImportRows(t, mapping).skipped).toHaveLength(1);
  });
});

describe("duplicados probables", () => {
  it("por correo (sin mayúsculas) o por nombre y empresa, contra la base y dentro del archivo", () => {
    const existing = [
      { email: "ana@x.test", full_name: "Ana", company_name: null },
      { email: null, full_name: "Bruno  Reservado", company_name: "Cliente Cía." },
    ];
    const result = classifyRows(
      [
        row("Otra Ana", { email: "ana@x.test" }),
        row("bruno reservado", { company: "cliente cía." }),
        row("Bruno Reservado"), // otra empresa (ninguna): no es duplicado
        row("Carla", { email: "carla@x.test" }),
        row("Carla Dos", { email: "carla@x.test" }),
        row("Dani", { company: "Acme" }),
        row("DANI", { company: "acme" }),
      ],
      existing,
    );
    expect(result.map((r) => r.duplicate)).toEqual(["base", "base", null, null, "archivo", null, "archivo"]);
  });
});

describe("clave del lote", () => {
  it("sha256 hex estable del contenido normalizado", async () => {
    const rows = [row("Ana", { email: "ana@x.test" })];
    const key = await batchKey(rows);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(await batchKey([row("Ana", { email: "ana@x.test" })])).toBe(key);
    expect(await batchKey([row("Ana", { email: "ana2@x.test" })])).not.toBe(key);
    expect(canonicalBatch(rows)).toBe('[["Ana","ana@x.test",null,null,null,null]]');
  });

  it("el mismo archivo con BOM, ; o CRLF da la misma clave", async () => {
    const m = { full_name: 0, email: 1, phone: null, company: null, source: null, notes: null };
    const a = buildImportRows(table("nombre,correo\nAna,ana@x.test\n"), m).rows;
    const b = buildImportRows(table("﻿nombre;correo\r\nAna ;ANA@x.test\r\n"), m).rows;
    expect(await batchKey(a)).toBe(await batchKey(b));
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
  employee: "00000000-0000-0000-0000-0000000000a2",
  contractor: "00000000-0000-0000-0000-0000000000a3",
  viewer: "00000000-0000-0000-0000-0000000000a4",
  crmContractor: "00000000-0000-0000-0000-0000000000a5",
} as const;
const OWNER_AGENT_GRANT = "00000000-0000-0000-0000-0000000000e1";
// Contactos del seed: Ana Asignada (empresa 0201) y Bruno Reservado (empresa 0202).
const SEED = {
  anaEmail: "ana@asignado.example.test",
  bruno: "Bruno Reservado",
  brunoCompany: "Cliente Reservado Cía.",
};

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

describe.skipIf(!hasDb)("I1 import_contacts: lote idempotente bajo RLS", () => {
  let admin: Db;
  // Sufijo por corrida: la base local puede conservar datos de corridas anteriores.
  const run = randomUUID().slice(0, 8);
  const tag = `I1 ${run}`;
  const company = `${tag} Empresa`;
  const batchIds: string[] = [];

  async function counts() {
    const [contacts, companies, batches] = await Promise.all([
      admin.from("contact").select("id", { count: "exact", head: true }).eq("workspace_id", WS),
      admin.from("company").select("id", { count: "exact", head: true }).eq("workspace_id", WS),
      admin.from("import_batch").select("id", { count: "exact", head: true }).eq("workspace_id", WS),
    ]);
    return { contacts: contacts.count, companies: companies.count, batches: batches.count };
  }

  async function importAs(user: string, rows: ImportRow[], key?: string) {
    const res = await asUser(user).rpc("import_contacts", {
      p_workspace: WS,
      p_batch_key: key ?? (await batchKey(rows)),
      p_rows: rows,
    });
    const data = res.data as ImportResult | null;
    if (data?.batch_id) batchIds.push(data.batch_id);
    return { data, error: res.error };
  }

  const createdUsers: string[] = [];
  const createdWorkspaces: string[] = [];
  const createdMemberships: string[] = [];

  async function newUser(prefix: string): Promise<string> {
    const { data, error } = await admin.auth.admin.createUser({
      email: `i1-${prefix}-${randomUUID()}@example.test`,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    createdUsers.push(data.user.id);
    return data.user.id;
  }

  async function addMembership(ws: string, user: string, role: string, status: string): Promise<string> {
    const id = randomUUID();
    expect((await admin.from("membership").insert({ id, workspace_id: ws, user_id: user, role, status })).error).toBeNull();
    createdMemberships.push(id);
    return id;
  }

  beforeAll(() => {
    admin = createClient(env.url, env.serviceKey, { auth: noSession });
  });

  afterAll(async () => {
    await admin.from("contact").delete().eq("workspace_id", WS).like("full_name", `${tag}%`);
    await admin.from("company").delete().eq("workspace_id", WS).like("name", `${tag}%`);
    if (batchIds.length) await admin.from("import_batch").delete().in("id", batchIds);
    if (createdMemberships.length) await admin.from("membership").delete().in("id", createdMemberships);
    if (createdWorkspaces.length) await admin.from("workspace").delete().in("id", createdWorkspaces);
    for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  });

  // 3 contactos, uno duplicado por correo de un contacto del seed.
  const acceptance: ImportRow[] = [
    row(`${tag} Duplicada`, { email: SEED.anaEmail.toUpperCase() }),
    row(`${tag} Uno`, { email: `uno.${run}@i1.example.test`, company }),
    row(`${tag} Dos`, { phone: "+593 99 000 0000", company: `  ${company.toUpperCase()} ` }),
  ];

  it("1. el owner importa 3 filas con un duplicado: crea 2 y la empresa una sola vez", async () => {
    const before = await counts();
    const { data, error } = await importAs(USER.owner, acceptance);
    expect(error).toBeNull();
    expect(data).toMatchObject({
      row_count: 3,
      created_count: 2,
      duplicate_count: 1,
      companies_created: 1,
      already_imported: false,
    });

    const after = await counts();
    expect(after.contacts).toBe((before.contacts ?? 0) + 2);
    expect(after.companies).toBe((before.companies ?? 0) + 1);
    expect(after.batches).toBe((before.batches ?? 0) + 1);

    const created = await admin
      .from("contact")
      .select("full_name, email, phone, company_id")
      .eq("workspace_id", WS)
      .like("full_name", `${tag}%`)
      .order("full_name");
    expect(created.data).toHaveLength(2);
    const companyIds = new Set(created.data!.map((c) => c.company_id));
    expect(companyIds.size).toBe(1);
    expect([...companyIds][0]).not.toBeNull();
    expect(created.data!.find((c) => c.full_name === `${tag} Uno`)?.email).toBe(`uno.${run}@i1.example.test`);

    const batch = await admin.from("import_batch").select("source, created_by").eq("id", data!.batch_id).single();
    expect(batch.data).toEqual({ source: "csv", created_by: USER.owner });
  });

  it("2. repetir el mismo lote devuelve el mismo resultado y no crea nada", async () => {
    const first = await admin
      .from("import_batch")
      .select("id, row_count, created_count")
      .eq("workspace_id", WS)
      .eq("batch_key", await batchKey(acceptance))
      .single();
    expect(first.error).toBeNull();

    const before = await counts();
    const { data, error } = await importAs(USER.owner, acceptance);
    expect(error).toBeNull();
    expect(data).toMatchObject({
      batch_id: first.data!.id,
      row_count: 3,
      created_count: 2,
      duplicate_count: 1,
      already_imported: true,
    });
    expect(await counts()).toEqual(before);

    // También para el employee: el lote es del workspace, no de la persona.
    const again = await importAs(USER.employee, acceptance);
    expect(again.error).toBeNull();
    expect(again.data).toMatchObject({ batch_id: first.data!.id, created_count: 2, already_imported: true });
    expect(await counts()).toEqual(before);
  });

  it("3. duplicado por correo dentro del lote y por nombre y empresa contra la base", async () => {
    const before = await counts();
    const rows = [
      row(`${tag} Correo A`, { email: `repetido.${run}@i1.example.test` }),
      row(`${tag} Correo B`, { email: `REPETIDO.${run}@I1.EXAMPLE.TEST` }),
      row(SEED.bruno.toLowerCase(), { company: SEED.brunoCompany.toUpperCase() }),
    ];
    const { data, error } = await importAs(USER.employee, rows);
    expect(error).toBeNull();
    expect(data).toMatchObject({ row_count: 3, created_count: 1, duplicate_count: 2, already_imported: false });
    const after = await counts();
    expect(after.contacts).toBe((before.contacts ?? 0) + 1);
    expect(after.companies).toBe(before.companies);
  });

  it("4. el contractor y el viewer no importan y no se crea nada", async () => {
    const rows = [row(`${tag} Prohibido`, { company: `${tag} Prohibida` })];
    const before = await counts();
    for (const user of [USER.contractor, USER.crmContractor, USER.viewer]) {
      const { data, error } = await importAs(user, rows);
      expect(error).not.toBeNull();
      expect(data).toBeNull();
    }
    expect(await counts()).toEqual(before);
  });

  it("5. el contractor y el viewer no ven los lotes", async () => {
    for (const user of [USER.contractor, USER.crmContractor, USER.viewer]) {
      const { data, error } = await asUser(user).from("import_batch").select("id").eq("workspace_id", WS);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    const owner = await asUser(USER.owner).from("import_batch").select("id").in("id", batchIds);
    expect(owner.data?.length).toBeGreaterThan(0);
  });

  it("6. no se registra un lote a nombre de otra persona ni se modifican los lotes", async () => {
    const key = await batchKey([row(`${tag} A mano`)]);
    const forged = await asUser(USER.employee)
      .from("import_batch")
      .insert({ workspace_id: WS, batch_key: key, row_count: 1, created_count: 0, created_by: USER.owner });
    expect(forged.error).not.toBeNull();

    const upd = await asUser(USER.owner).from("import_batch").update({ created_count: 0 }).in("id", batchIds).select("id");
    expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true);
  });

  it("7. clave de lote inválida o filas inválidas fallan sin crear nada", async () => {
    const before = await counts();
    const bad = await importAs(USER.owner, [row(`${tag} Clave`)], "no-es-sha256");
    expect(bad.error).not.toBeNull();
    const badRow = await importAs(USER.owner, [row(`${tag} Buena`), row("   ")]);
    expect(badRow.error).not.toBeNull();
    expect(await counts()).toEqual(before);
  });

  it("8. anon no puede ejecutar la RPC", async () => {
    const anon = createClient(env.url, env.anonKey, { auth: noSession });
    const rows = [row(`${tag} Anon`)];
    const { error } = await anon.rpc("import_contacts", {
      p_workspace: WS,
      p_batch_key: await batchKey(rows),
      p_rows: rows,
    });
    expect(error).not.toBeNull();
  });

  it("9. el owner de otro workspace no importa en WS ni ve sus lotes", async () => {
    const outsider = await newUser("otro");
    const ws = randomUUID();
    expect((await admin.from("workspace").insert({ id: ws, name: "I1 otro", created_by: outsider })).error).toBeNull();
    createdWorkspaces.push(ws);
    await addMembership(ws, outsider, "owner", "active");

    const before = await counts();
    const { data, error } = await importAs(outsider, [row(`${tag} Intrusa`, { company: `${tag} Intrusa SA` })]);
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
    expect(await counts()).toEqual(before);

    const seen = await asUser(outsider).from("import_batch").select("id").eq("workspace_id", WS);
    expect(seen.error).toBeNull();
    expect(seen.data).toEqual([]);
  });

  it("10. un miembro revocado no importa ni ve los lotes", async () => {
    const member = await newUser("revocado");
    const mid = await addMembership(WS, member, "employee", "active");
    const db = asUser(member);
    expect((await db.from("import_batch").select("id").in("id", batchIds)).data?.length).toBeGreaterThan(0);

    expect((await admin.from("membership").update({ status: "revoked" }).eq("id", mid)).error).toBeNull();
    const before = await counts();
    const { data, error } = await importAs(member, [row(`${tag} Revocado`)]);
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
    expect(await counts()).toEqual(before);

    const seen = await db.from("import_batch").select("id").eq("workspace_id", WS);
    expect(seen.error).toBeNull();
    expect(seen.data).toEqual([]);
  });

  it("11. un agente en nombre del owner no importa y no se crea nada", async () => {
    const agent = asUser(USER.owner, { agent_grant_id: OWNER_AGENT_GRANT });
    const rows = [row(`${tag} Agente`, { company: `${tag} Agente SA` })];
    const before = await counts();
    const { data, error } = await agent.rpc("import_contacts", {
      p_workspace: WS,
      p_batch_key: await batchKey(rows),
      p_rows: rows,
    });
    expect(error).not.toBeNull();
    expect(data).toBeNull();
    expect(await counts()).toEqual(before);

    const forged = await agent
      .from("import_batch")
      .insert({ workspace_id: WS, batch_key: await batchKey(rows), row_count: 1, created_count: 0, created_by: USER.owner });
    expect(forged.error).not.toBeNull();
    expect(await counts()).toEqual(before);
  });
});
