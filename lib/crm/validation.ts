// Validación del CRM (C2). Funciones puras: las usan las Server Actions de
// app/espacio/personas y las pruebas. Mensajes en español, sin detalles internos.
import { parseUuid, type Validation } from "@/lib/profile";

export const NAME_MAX = 160;
export const TEXT_MAX = 2000;
export const SHORT_MAX = 200;

export const STAGES = ["contacto", "conversacion", "propuesta", "ganada", "perdida"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  contacto: "Contacto",
  conversacion: "Conversación",
  propuesta: "Propuesta",
  ganada: "Ganada",
  perdida: "Perdida",
};

type Input = Record<string, unknown>;

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

function required(raw: unknown, label: string, max = NAME_MAX): Validation<string> {
  const value = text(raw);
  if (!value) return { ok: false, error: `${label} es obligatorio.` };
  if (value.length > max) return { ok: false, error: `${label} admite hasta ${max} caracteres.` };
  return { ok: true, value };
}

function optional(raw: unknown, label: string, max = SHORT_MAX): Validation<string | null> {
  const value = text(raw);
  if (!value) return { ok: true, value: null };
  if (value.length > max) return { ok: false, error: `${label} admite hasta ${max} caracteres.` };
  return { ok: true, value };
}

// Id opcional (select con opción vacía). Un valor que no es UUID es inválido.
function optionalId(raw: unknown, error: string): Validation<string | null> {
  const value = text(raw);
  if (!value) return { ok: true, value: null };
  const id = parseUuid(value);
  return id ? { ok: true, value: id } : { ok: false, error };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Correo opcional; si llega, válido y en minúsculas (lo exige también la tabla).
export function validateEmail(raw: unknown): Validation<string | null> {
  const value = text(raw).toLowerCase();
  if (!value) return { ok: true, value: null };
  if (value.length > 254 || !EMAIL_RE.test(value)) return { ok: false, error: "El correo no es válido." };
  return { ok: true, value };
}

export function parseStage(raw: unknown): Stage | null {
  const value = text(raw);
  return (STAGES as readonly string[]).includes(value) ? (value as Stage) : null;
}

export type CompanyInput = { name: string; website: string | null; notes: string | null };

export function validateCompany(input: Input): Validation<CompanyInput> {
  const name = required(input.name, "El nombre");
  if (!name.ok) return name;
  const website = optional(input.website, "La web");
  if (!website.ok) return website;
  const notes = optional(input.notes, "Las notas", TEXT_MAX);
  if (!notes.ok) return notes;
  return { ok: true, value: { name: name.value, website: website.value, notes: notes.value } };
}

export type ContactInput = {
  full_name: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  notes: string | null;
  company_id: string | null;
};

export function validateContact(input: Input): Validation<ContactInput> {
  const name = required(input.full_name, "El nombre");
  if (!name.ok) return name;
  const email = validateEmail(input.email);
  if (!email.ok) return email;
  const phone = optional(input.phone, "El teléfono", 40);
  if (!phone.ok) return phone;
  const source = optional(input.source, "La fuente");
  if (!source.ok) return source;
  const notes = optional(input.notes, "Las notas", TEXT_MAX);
  if (!notes.ok) return notes;
  const company = optionalId(input.company_id, "La empresa no es válida.");
  if (!company.ok) return company;
  return {
    ok: true,
    value: {
      full_name: name.value,
      email: email.value,
      phone: phone.value,
      source: source.value,
      notes: notes.value,
      company_id: company.value,
    },
  };
}

// Importe opcional: acepta "1500", "1500.5" o "1500,50". Nunca negativo.
export function parseAmount(raw: unknown): Validation<number | null> {
  const value = text(raw).replace(/\s/g, "").replace(",", ".");
  if (!value) return { ok: true, value: null };
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
    return { ok: false, error: "El importe debe ser un número positivo con hasta 2 decimales." };
  }
  return { ok: true, value: Number(value) };
}

// Etapa y motivo: pasar a Perdida exige motivo; en otra etapa el motivo se borra.
export function validateStageChange(
  rawStage: unknown,
  rawReason: unknown,
): Validation<{ stage: Stage; lost_reason: string | null }> {
  const stage = parseStage(rawStage);
  if (!stage) return { ok: false, error: "Elige una etapa válida." };
  if (stage !== "perdida") return { ok: true, value: { stage, lost_reason: null } };
  const reason = optional(rawReason, "El motivo", TEXT_MAX);
  if (!reason.ok) return reason;
  if (!reason.value) return { ok: false, error: "Indica el motivo para marcarla como perdida." };
  return { ok: true, value: { stage, lost_reason: reason.value } };
}

export type OpportunityInput = {
  title: string;
  contact_id: string | null;
  company_id: string | null;
  stage: Stage;
  lost_reason: string | null;
  amount: number | null;
  currency: string | null;
};

export function validateOpportunity(input: Input): Validation<OpportunityInput> {
  const title = required(input.title, "El título");
  if (!title.ok) return title;
  const contact = optionalId(input.contact_id, "El contacto no es válido.");
  if (!contact.ok) return contact;
  const company = optionalId(input.company_id, "La empresa no es válida.");
  if (!company.ok) return company;
  if (!contact.value && !company.value) return { ok: false, error: "Elige un contacto o una empresa." };
  const stage = validateStageChange(input.stage || "contacto", input.lost_reason);
  if (!stage.ok) return stage;
  const amount = parseAmount(input.amount);
  if (!amount.ok) return amount;
  let currency: string | null = null;
  if (amount.value !== null) {
    currency = text(input.currency).toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      return { ok: false, error: "Indica la moneda con 3 letras (por ejemplo, USD)." };
    }
  }
  return {
    ok: true,
    value: {
      title: title.value,
      contact_id: contact.value,
      company_id: company.value,
      stage: stage.value.stage,
      lost_reason: stage.value.lost_reason,
      amount: amount.value,
      currency,
    },
  };
}

// Importe con su moneda. Nunca suma monedas distintas: se formatea uno a uno.
export function formatAmount(amount: number | null, currency: string | null): string {
  if (amount === null || !currency) return "Sin importe";
  try {
    return new Intl.NumberFormat("es-EC", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
