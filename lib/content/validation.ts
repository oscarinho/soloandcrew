// Piezas de contenido (E1). Funciones puras: las usan las Server Actions de
// app/espacio/contenido, el contador del editor y las pruebas.
import { isIsoDate } from "@/lib/dates";
import { parseUuid, type Validation } from "@/lib/profile";
import { isLocalTime, safeTimezone, zonedToUtc } from "./time";

export const CONTENT_STATUSES = ["idea", "borrador", "revision", "aprobado", "publicado"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_STATUS_LABEL: Record<ContentStatus, string> = {
  idea: "Idea",
  borrador: "Borrador",
  revision: "En revisión",
  aprobado: "Aprobada",
  publicado: "Publicada",
};

// Estados que se eligen al editar. 'aprobado' solo con approve_content_piece y
// 'publicado' solo con «Marcar publicada».
export const EDITABLE_STATUSES = ["idea", "borrador", "revision"] as const;
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

export const CHANNELS = ["linkedin", "instagram", "facebook", "youtube", "tiktok", "newsletter", "otro"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABEL: Record<Channel, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
  newsletter: "Newsletter",
  otro: "Otro",
};

// Límite de caracteres del texto por canal (null = sin límite propio).
export const CHANNEL_LIMIT: Record<Channel, number | null> = {
  linkedin: 3000,
  instagram: 2200,
  facebook: null,
  youtube: 5000,
  tiktok: 2200,
  newsletter: null,
  otro: null,
};

export const TITLE_MAX = 160;
export const BODY_MAX = 20000;
export const URL_MAX = 2000;
export const CONTENT_BRAND_SLUG = /^[a-z0-9-]{1,40}$/;

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

// Caracteres como los cuenta una persona: puntos de código (un emoji simple = 1).
export function charCount(value: string): number {
  return Array.from(value).length;
}

export type Counter = { count: number; limit: number | null; remaining: number | null; over: boolean };

export function counterFor(body: string, channel: Channel): Counter {
  const count = charCount(body);
  const limit = CHANNEL_LIMIT[channel];
  if (limit === null) return { count, limit, remaining: null, over: false };
  return { count, limit, remaining: limit - count, over: count > limit };
}

export function counterLabel(c: Counter): string {
  return c.limit === null ? `${c.count} caracteres` : `${c.count} / ${c.limit}`;
}

export function parseChannel(raw: unknown): Channel | null {
  const v = text(raw);
  return (CHANNELS as readonly string[]).includes(v) ? (v as Channel) : null;
}

export function parseContentStatus(raw: unknown): ContentStatus | null {
  const v = text(raw);
  return (CONTENT_STATUSES as readonly string[]).includes(v) ? (v as ContentStatus) : null;
}

export type ContentFields = {
  title: string;
  body: string;
  channel: Channel;
  status: EditableStatus;
  planned_for: string | null;
  timezone: string;
};

// Campos del editor. planned_date/planned_time son hora local en `timezone`
// (zona del perfil); se guardan como instante UTC.
export function validateContent(
  input: Record<string, unknown>,
  timezone: string | null | undefined,
): Validation<ContentFields> {
  const title = text(input.title);
  if (!title) return { ok: false, error: "El título es obligatorio." };
  if (charCount(title) > TITLE_MAX) return { ok: false, error: `El título admite hasta ${TITLE_MAX} caracteres.` };

  // El cuerpo conserva sus espacios y saltos internos; solo se recorta al final.
  const body = typeof input.body === "string" ? input.body.replace(/\r\n/g, "\n").trimEnd() : "";
  if (charCount(body) > BODY_MAX) return { ok: false, error: `El texto admite hasta ${BODY_MAX} caracteres.` };

  const channel = parseChannel(input.channel);
  if (!channel) return { ok: false, error: "Canal no válido." };
  if (counterFor(body, channel).over) {
    return {
      ok: false,
      error: `El texto supera el límite de ${CHANNEL_LIMIT[channel]} caracteres de ${CHANNEL_LABEL[channel]}.`,
    };
  }

  const status = text(input.status) || "idea";
  if (!(EDITABLE_STATUSES as readonly string[]).includes(status)) return { ok: false, error: "Estado no válido." };

  const tz = safeTimezone(timezone);
  const date = text(input.planned_date);
  const time = text(input.planned_time);
  let planned_for: string | null = null;
  if (date || time) {
    if (!isIsoDate(date)) return { ok: false, error: "La fecha planificada no es válida." };
    const t = time || "09:00";
    if (!isLocalTime(t)) return { ok: false, error: "La hora planificada no es válida." };
    planned_for = zonedToUtc(date, t, tz).toISOString();
  }

  return { ok: true, value: { title, body, channel, status: status as EditableStatus, planned_for, timezone: tz } };
}

export function validateContentCompany(input: Record<string, unknown>): Validation<string | null> {
  const raw = text(input.company_id);
  if (!raw) return { ok: true, value: null };
  const id = parseUuid(raw);
  return id ? { ok: true, value: id } : { ok: false, error: "Empresa no válida." };
}

export function validatePublishedUrl(raw: unknown): Validation<string> {
  const value = text(raw);
  if (!value) return { ok: false, error: "La URL de la publicación es obligatoria." };
  if (value.length > URL_MAX || /\s/.test(value)) return { ok: false, error: "La URL no es válida." };
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return { ok: false, error: "La URL debe empezar por https://." };
    }
  } catch {
    return { ok: false, error: "La URL no es válida." };
  }
  return { ok: true, value };
}

// Acciones que la UI ofrece según estado y rol. La base de datos es la autoridad.
export function contentActions(status: ContentStatus, opts: { canWrite: boolean; canApprove: boolean }) {
  return {
    edit: opts.canWrite && status !== "publicado",
    sendToReview: opts.canWrite && (status === "idea" || status === "borrador"),
    approve: opts.canApprove && (status === "borrador" || status === "revision"),
    markPublished: opts.canWrite && status === "aprobado",
  };
}
