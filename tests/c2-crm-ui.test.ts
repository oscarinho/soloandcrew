// C2 — CRM: validación y búsqueda (funciones puras) y búsqueda real como contractor.
// La parte de base de datos sigue el estilo N4: corre contra el Supabase local del
// job `db` de CI; sin SUPABASE_TEST_* se salta.
import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { searchCompanies, searchContacts, searchOpportunities } from "@/lib/crm/queries";
import { escapeLike, ilikeOrFilter, normalizeSearchTerm, pageRange, PAGE_SIZE, parsePage } from "@/lib/crm/search";
import {
  formatAmount,
  validateCompany,
  validateContact,
  validateEmail,
  validateOpportunity,
  validateStageChange,
} from "@/lib/crm/validation";
import type { Database } from "@/lib/supabase/types";

const UUID = "00000000-0000-0000-0000-000000000201";

describe("validación del CRM", () => {
  it("el nombre es obligatorio", () => {
    expect(validateCompany({ name: "  " }).ok).toBe(false);
    expect(validateContact({ full_name: "" }).ok).toBe(false);
    expect(validateOpportunity({ title: "", company_id: UUID }).ok).toBe(false);
    expect(validateCompany({ name: " Acme " })).toEqual({ ok: true, value: { name: "Acme", website: null, notes: null } });
  });

  it("el correo es válido y se guarda en minúsculas", () => {
    expect(validateEmail("  Ana@Example.COM ")).toEqual({ ok: true, value: "ana@example.com" });
    expect(validateEmail("")).toEqual({ ok: true, value: null });
    expect(validateEmail("ana@").ok).toBe(false);
    expect(validateEmail("ana example@x.com").ok).toBe(false);
    const c = validateContact({ full_name: "Ana", email: "ANA@X.IO" });
    expect(c.ok && c.value.email).toBe("ana@x.io");
    expect(validateContact({ full_name: "Ana", email: "no-es-correo" }).ok).toBe(false);
  });

  it("la empresa del contacto debe ser un UUID", () => {
    expect(validateContact({ full_name: "Ana", company_id: "x" }).ok).toBe(false);
    const c = validateContact({ full_name: "Ana", company_id: UUID });
    expect(c.ok && c.value.company_id).toBe(UUID);
  });

  it("si hay importe, la moneda es de 3 letras", () => {
    const base = { title: "Web", company_id: UUID };
    expect(validateOpportunity({ ...base, amount: "100" }).ok).toBe(false);
    expect(validateOpportunity({ ...base, amount: "100", currency: "US" }).ok).toBe(false);
    expect(validateOpportunity({ ...base, amount: "100", currency: "US1" }).ok).toBe(false);
    const ok = validateOpportunity({ ...base, amount: "1500,5", currency: "usd" });
    expect(ok.ok && ok.value).toMatchObject({ amount: 1500.5, currency: "USD" });
    const none = validateOpportunity({ ...base, currency: "EUR" });
    expect(none.ok && none.value).toMatchObject({ amount: null, currency: null });
    expect(validateOpportunity({ ...base, amount: "-5", currency: "USD" }).ok).toBe(false);
  });

  it("la oportunidad necesita contacto o empresa", () => {
    expect(validateOpportunity({ title: "Web" }).ok).toBe(false);
  });

  it("Perdida exige motivo; otras etapas lo borran", () => {
    expect(validateStageChange("perdida", "").ok).toBe(false);
    expect(validateStageChange("perdida", "   ").ok).toBe(false);
    expect(validateStageChange("perdida", "Precio")).toEqual({
      ok: true,
      value: { stage: "perdida", lost_reason: "Precio" },
    });
    expect(validateStageChange("ganada", "Precio")).toEqual({ ok: true, value: { stage: "ganada", lost_reason: null } });
    expect(validateStageChange("otra", null).ok).toBe(false);
    expect(validateOpportunity({ title: "Web", company_id: UUID, stage: "perdida" }).ok).toBe(false);
  });

  it("formatea cada importe con su moneda", () => {
    expect(formatAmount(null, null)).toBe("Sin importe");
    expect(formatAmount(10, "USD")).toContain("10");
    expect(formatAmount(10, "EUR")).toMatch(/€|EUR/);
  });
});

describe("búsqueda del CRM", () => {
  it("escapa comodines de LIKE", () => {
    expect(escapeLike("50%")).toBe("50\\%");
    expect(escapeLike("a_b")).toBe("a\\_b");
    expect(escapeLike("c:\\x")).toBe("c:\\\\x");
    expect(escapeLike("a*b")).toBe("ab");
  });

  it("comas, puntos y paréntesis no rompen el filtro or()", () => {
    expect(ilikeOrFilter(["name"], "Pérez, Juan")).toBe('name.ilike."*Pérez, Juan*"');
    expect(ilikeOrFilter(["full_name", "email"], "a.b(c)")).toBe('full_name.ilike."*a.b(c)*",email.ilike."*a.b(c)*"');
    expect(ilikeOrFilter(["name"], '10%_"x"')).toBe('name.ilike."*10\\\\%\\\\_\\"x\\"*"');
  });

  it("sin término no hay filtro", () => {
    expect(ilikeOrFilter(["name"], "   ")).toBeNull();
    expect(ilikeOrFilter(["name"], "***")).toBeNull();
  });

  it("normaliza término y página", () => {
    expect(normalizeSearchTerm("  ana   pérez ")).toBe("ana pérez");
    expect(normalizeSearchTerm(42)).toBe("");
    expect(normalizeSearchTerm("x".repeat(500))).toHaveLength(100);
    expect(parsePage("3")).toBe(3);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(pageRange(1)).toEqual({ from: 0, to: PAGE_SIZE });
    expect(pageRange(2)).toEqual({ from: PAGE_SIZE, to: 2 * PAGE_SIZE });
  });
});

// Base de datos ---------------------------------------------------------------

const env = {
  url: process.env.SUPABASE_TEST_URL ?? "",
  anonKey: process.env.SUPABASE_TEST_ANON_KEY ?? "",
  serviceKey: process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "",
  jwtSecret: process.env.SUPABASE_TEST_JWT_SECRET ?? "",
};
const hasDb = Boolean(env.url && env.anonKey && env.serviceKey && env.jwtSecret);

// IDs fijos de supabase/seed.sql (bloque CRM de C1).
const WS = "00000000-0000-0000-0000-0000000000b1";
const OWNER = "00000000-0000-0000-0000-0000000000a1";
const CRM_CONTRACTOR = "00000000-0000-0000-0000-0000000000a5";
const COMPANY = { assigned: "00000000-0000-0000-0000-000000000201", other: "00000000-0000-0000-0000-000000000202" };
const CONTACT = { assigned: "00000000-0000-0000-0000-000000000211", other: "00000000-0000-0000-0000-000000000212" };
const OPP = { assigned: "00000000-0000-0000-0000-000000000221", other: "00000000-0000-0000-0000-000000000222" };

function signJwt(sub: string): string {
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64(JSON.stringify({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 }));
  const signature = createHmac("sha256", env.jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

function asUser(sub: string): SupabaseClient<Database> {
  return createClient<Database>(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${signJwt(sub)}` } },
  });
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe.skipIf(!hasDb)("C2 búsqueda con RLS", () => {
  it("el contractor solo encuentra su cliente asignado", async () => {
    const db = asUser(CRM_CONTRACTOR);

    const companies = await searchCompanies(db, WS, "Cliente", 1);
    expect(companies.error).toBe(false);
    expect(ids(companies.rows)).toEqual([COMPANY.assigned]);

    // Por correo (dominio común a ambos) y por nombre de empresa ajena.
    const byEmail = await searchContacts(db, WS, "example.test", 1);
    expect(byEmail.error).toBe(false);
    expect(ids(byEmail.rows)).toEqual([CONTACT.assigned]);
    expect((await searchContacts(db, WS, "Reservado", 1)).rows).toEqual([]);

    const opps = await searchOpportunities(db, WS, "Cliente", 1);
    expect(opps.error).toBe(false);
    expect(ids(opps.rows)).toEqual([OPP.assigned]);
    expect((await searchOpportunities(db, WS, "Mantenimiento", 1)).rows).toEqual([]);

    expect(ids((await searchOpportunities(db, WS, "", 1)).rows)).not.toContain(OPP.other);
    expect(ids((await searchContacts(db, WS, "", 1)).rows)).not.toContain(CONTACT.other);
    expect(ids((await searchCompanies(db, WS, "", 1)).rows)).not.toContain(COMPANY.other);
  });

  it("el owner ve ambas empresas y los comodines se buscan literalmente", async () => {
    const db = asUser(OWNER);
    const companies = await searchCompanies(db, WS, "Cliente", 1);
    expect(ids(companies.rows)).toEqual(expect.arrayContaining([COMPANY.assigned, COMPANY.other]));
    const wildcard = await searchCompanies(db, WS, "%", 1);
    expect(wildcard.error).toBe(false);
    expect(ids(wildcard.rows)).not.toContain(COMPANY.assigned);
    const comma = await searchContacts(db, WS, "Ana, Asignada", 1);
    expect(comma.error).toBe(false);
    expect(comma.rows).toEqual([]);
  });
});
