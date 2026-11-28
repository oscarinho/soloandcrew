// Consultas del CRM (C2). Reciben el cliente con la sesión del usuario
// (lib/supabase/server.ts): la RLS decide qué filas ve cada rol.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { ilikeOrFilter, pageRange, PAGE_SIZE } from "./search";

type Db = SupabaseClient<Database>;

export type Page<T> = { rows: T[]; hasMore: boolean; error: boolean };

// Límite de ids intermedios (empresas o contactos que coinciden) en una búsqueda.
const MATCH_LIMIT = 200;

function toPage<T>(data: T[] | null, error: unknown): Page<T> {
  if (error || !data) return { rows: [], hasMore: false, error: Boolean(error) };
  return { rows: data.slice(0, PAGE_SIZE), hasMore: data.length > PAGE_SIZE, error: false };
}

async function matchingCompanyIds(db: Db, workspaceId: string, term: string): Promise<string[]> {
  const filter = ilikeOrFilter(["name"], term);
  if (!filter) return [];
  const { data } = await db.from("company").select("id").eq("workspace_id", workspaceId).or(filter).limit(MATCH_LIMIT);
  return (data ?? []).map((r) => r.id);
}

async function matchingContactIds(db: Db, workspaceId: string, term: string): Promise<string[]> {
  const filter = ilikeOrFilter(["full_name", "email"], term);
  if (!filter) return [];
  const { data } = await db.from("contact").select("id").eq("workspace_id", workspaceId).or(filter).limit(MATCH_LIMIT);
  return (data ?? []).map((r) => r.id);
}

// Los ids vienen de la base (UUID), no del usuario: van sin comillas en in().
function inFilter(column: string, ids: string[]): string | null {
  return ids.length ? `${column}.in.(${ids.join(",")})` : null;
}

export type CompanyRow = { id: string; name: string; website: string | null };

export async function searchCompanies(db: Db, workspaceId: string, term: string, page: number) {
  const { from, to } = pageRange(page);
  let q = db.from("company").select("id, name, website").eq("workspace_id", workspaceId);
  const filter = ilikeOrFilter(["name", "website"], term);
  if (filter) q = q.or(filter);
  const { data, error } = await q.order("name").order("id").range(from, to);
  return toPage<CompanyRow>(data, error);
}

export type ContactRow = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  company_id: string | null;
};

// Nombre, correo o nombre de la empresa.
export async function searchContacts(db: Db, workspaceId: string, term: string, page: number) {
  const { from, to } = pageRange(page);
  let q = db.from("contact").select("id, full_name, email, phone, company_id").eq("workspace_id", workspaceId);
  const own = ilikeOrFilter(["full_name", "email"], term);
  if (own) {
    const byCompany = inFilter("company_id", await matchingCompanyIds(db, workspaceId, term));
    q = q.or([own, byCompany].filter(Boolean).join(","));
  }
  const { data, error } = await q.order("full_name").order("id").range(from, to);
  return toPage<ContactRow>(data, error);
}

export type OpportunityRow = {
  id: string;
  title: string;
  stage: Database["public"]["Enums"]["opportunity_stage"];
  amount: number | null;
  currency: string | null;
  lost_reason: string | null;
  contact_id: string | null;
  company_id: string | null;
};

const OPP_COLUMNS = "id, title, stage, amount, currency, lost_reason, contact_id, company_id";

// Título, o contacto (nombre/correo) o empresa que coinciden.
export async function searchOpportunities(db: Db, workspaceId: string, term: string, page: number) {
  const { from, to } = pageRange(page);
  let q = db.from("opportunity").select(OPP_COLUMNS).eq("workspace_id", workspaceId);
  const own = ilikeOrFilter(["title"], term);
  if (own) {
    const [companies, contacts] = await Promise.all([
      matchingCompanyIds(db, workspaceId, term),
      matchingContactIds(db, workspaceId, term),
    ]);
    q = q.or([own, inFilter("company_id", companies), inFilter("contact_id", contacts)].filter(Boolean).join(","));
  }
  const { data, error } = await q.order("updated_at", { ascending: false }).order("id").range(from, to);
  return toPage<OpportunityRow>(data, error);
}

function uniqueIds(ids: (string | null)[]): string[] {
  return [...new Set(ids.filter((x): x is string => Boolean(x)))];
}

// Nombres por id para mostrar empresa o contacto en listas (solo los visibles por RLS).
export async function companyNames(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = uniqueIds(ids);
  if (!unique.length) return new Map();
  const { data } = await db.from("company").select("id, name").in("id", unique);
  return new Map((data ?? []).map((r) => [r.id, r.name]));
}

export async function contactNames(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = uniqueIds(ids);
  if (!unique.length) return new Map();
  const { data } = await db.from("contact").select("id, full_name").in("id", unique);
  return new Map((data ?? []).map((r) => [r.id, r.full_name]));
}

// Opciones de los selectores de los formularios (hasta 500, por nombre).
export async function companyOptions(db: Db, workspaceId: string) {
  const { data } = await db.from("company").select("id, name").eq("workspace_id", workspaceId).order("name").limit(500);
  return data ?? [];
}

export async function contactOptions(db: Db, workspaceId: string) {
  const { data } = await db
    .from("contact")
    .select("id, full_name")
    .eq("workspace_id", workspaceId)
    .order("full_name")
    .limit(500);
  return data ?? [];
}

export type CrmRole = "owner" | "employee" | "contractor" | "viewer" | null;

// Lo que la UI muestra. La RLS es la autoridad; esto solo evita botones inútiles.
export function crmPermissions(role: CrmRole) {
  return {
    canWrite: role === "owner" || role === "employee" || role === "contractor",
    canCreateCompany: role === "owner" || role === "employee",
  };
}

// Rol del usuario en el workspace (has_role usa la membresía activa).
export async function currentRole(db: Db, workspaceId: string): Promise<CrmRole> {
  const roles = ["owner", "employee", "contractor", "viewer"] as const;
  const results = await Promise.all(roles.map((role) => db.rpc("has_role", { ws: workspaceId, roles: [role] })));
  const i = results.findIndex((r) => r.data === true);
  return i >= 0 ? roles[i] : null;
}
