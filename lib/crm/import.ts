// I1 — Importar contactos desde CSV: mapeo de columnas, normalización de filas,
// duplicados probables y clave del lote. Funciones puras (sin node:crypto, para
// que el componente cliente pueda importar constantes y tipos).
// La RPC public.import_contacts vuelve a validar y a deduplicar: es la autoridad.
import type { CsvTable } from "@/lib/csv";
import { NAME_MAX, SHORT_MAX, TEXT_MAX, validateEmail } from "@/lib/crm/validation";
import type { Validation } from "@/lib/profile";

export const IMPORT_FIELDS = ["full_name", "email", "phone", "company", "source", "notes"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_LABEL: Record<ImportField, string> = {
  full_name: "Nombre",
  email: "Correo",
  phone: "Teléfono",
  company: "Empresa",
  source: "Fuente",
  notes: "Notas",
};

const FIELD_MAX: Record<ImportField, number> = {
  full_name: NAME_MAX,
  email: 254,
  phone: 40,
  company: NAME_MAX,
  source: SHORT_MAX,
  notes: TEXT_MAX,
};

// Índice de columna del CSV para cada campo; null = no se importa.
export type ImportMapping = Record<ImportField, number | null>;

export type ImportRow = {
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  source: string | null;
  notes: string | null;
};

export type SkippedRow = { line: number; error: string };

// Nombres de cabecera habituales (Notion, Google, HubSpot, hojas en español).
const HEADER_HINTS: Record<ImportField, string[]> = {
  full_name: ["nombre", "name", "full name", "nombre completo", "contacto", "contact", "persona"],
  email: ["correo", "email", "e-mail", "mail", "correo electronico", "email address"],
  phone: ["telefono", "phone", "celular", "movil", "whatsapp", "phone number", "tel"],
  company: ["empresa", "company", "compania", "organizacion", "organization", "cliente", "account"],
  source: ["fuente", "source", "origen", "canal", "lead source"],
  notes: ["notas", "notes", "nota", "comentarios", "comments", "descripcion", "description"],
};

function normalizeHeader(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Propuesta inicial de mapeo por nombre de cabecera. Cada columna se usa una vez.
export function guessMapping(headers: string[]): ImportMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping = {} as ImportMapping;
  for (const field of IMPORT_FIELDS) {
    const i = normalized.findIndex((h, idx) => !used.has(idx) && HEADER_HINTS[field].includes(h));
    mapping[field] = i >= 0 ? i : null;
    if (i >= 0) used.add(i);
  }
  return mapping;
}

// Lee el mapeo del formulario (map_<campo> = índice o ""). Nombre obligatorio;
// una misma columna no puede ir a dos campos.
export function parseMapping(input: Record<string, unknown>, columnCount: number): Validation<ImportMapping> {
  const mapping = {} as ImportMapping;
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const raw = input[`map_${field}`];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      mapping[field] = null;
      continue;
    }
    if (!/^\d+$/.test(value) || Number(value) >= columnCount) {
      return { ok: false, error: "El mapeo de columnas no es válido." };
    }
    const index = Number(value);
    if (used.has(index)) return { ok: false, error: "Cada columna solo puede ir a un campo." };
    used.add(index);
    mapping[field] = index;
  }
  if (mapping.full_name === null) return { ok: false, error: "Elige qué columna es el nombre." };
  return { ok: true, value: mapping };
}

function clean(raw: string | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

// Notas: conserva los saltos de línea, solo recorta.
function cleanNotes(raw: string | undefined): string {
  return (raw ?? "").replace(/\r\n?/g, "\n").trim();
}

// Convierte las filas del CSV en filas a importar. Las inválidas se descartan
// con su número de fila (la cabecera es la fila 1).
export function buildImportRows(table: CsvTable, mapping: ImportMapping): { rows: ImportRow[]; skipped: SkippedRow[] } {
  const rows: ImportRow[] = [];
  const skipped: SkippedRow[] = [];
  const cell = (r: string[], field: ImportField) => {
    const i = mapping[field];
    return i === null ? undefined : r[i];
  };

  table.rows.forEach((r, idx) => {
    const line = idx + 2;
    const full_name = clean(cell(r, "full_name"));
    if (!full_name) {
      // Fila sin nombre: si además está vacía entera, se ignora sin avisar.
      if (r.some((c) => c.trim())) skipped.push({ line, error: "Sin nombre." });
      return;
    }
    const email = validateEmail(cell(r, "email"));
    if (!email.ok) {
      skipped.push({ line, error: "Correo no válido." });
      return;
    }
    const row: ImportRow = {
      full_name,
      email: email.value,
      phone: clean(cell(r, "phone")) || null,
      company: clean(cell(r, "company")) || null,
      source: clean(cell(r, "source")) || null,
      notes: cleanNotes(cell(r, "notes")) || null,
    };
    const tooLong = IMPORT_FIELDS.find((f) => (row[f] ?? "").length > FIELD_MAX[f]);
    if (tooLong) {
      skipped.push({ line, error: `${IMPORT_FIELD_LABEL[tooLong]} demasiado largo (máximo ${FIELD_MAX[tooLong]}).` });
      return;
    }
    rows.push(row);
  });

  return { rows, skipped };
}

// Claves de duplicado: correo en minúsculas, o nombre + empresa sin mayúsculas.
export function nameCompanyKey(name: string, company: string | null): string {
  return `${clean(name).toLowerCase()}|${clean(company ?? "").toLowerCase()}`;
}

export type ExistingContact = { email: string | null; full_name: string; company_name: string | null };

export type DuplicateReason = "base" | "archivo";

export type ClassifiedRow = ImportRow & { duplicate: DuplicateReason | null };

// Marca cada fila como duplicada contra la base o contra una fila anterior del archivo.
export function classifyRows(rows: ImportRow[], existing: ExistingContact[]): ClassifiedRow[] {
  const baseEmails = new Set(existing.filter((c) => c.email).map((c) => c.email!.toLowerCase()));
  const baseNames = new Set(existing.map((c) => nameCompanyKey(c.full_name, c.company_name)));
  const fileEmails = new Set<string>();
  const fileNames = new Set<string>();

  return rows.map((row) => {
    const email = row.email?.toLowerCase() ?? null;
    const key = nameCompanyKey(row.full_name, row.company);
    let duplicate: DuplicateReason | null = null;
    if ((email && baseEmails.has(email)) || baseNames.has(key)) duplicate = "base";
    else if ((email && fileEmails.has(email)) || fileNames.has(key)) duplicate = "archivo";
    if (!duplicate) {
      if (email) fileEmails.add(email);
      fileNames.add(key);
    }
    return { ...row, duplicate };
  });
}

// Contenido normalizado del lote: mismo archivo y mismo mapeo => misma cadena.
export function canonicalBatch(rows: ImportRow[]): string {
  return JSON.stringify(rows.map((r) => IMPORT_FIELDS.map((f) => r[f])));
}

// sha256 en hexadecimal (Web Crypto: existe en Node 18+ y en el navegador).
export async function batchKey(rows: ImportRow[]): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalBatch(rows)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type ImportResult = {
  batch_id: string;
  row_count: number;
  created_count: number;
  duplicate_count: number;
  companies_created?: number;
  already_imported: boolean;
};
