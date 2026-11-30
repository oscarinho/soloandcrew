// Validación de tareas (C3b). Funciones puras: las usan las Server Actions de
// app/espacio/tareas y las pruebas. Mensajes en español, sin detalles internos.
import { isIsoDate } from "@/lib/dates";
import { NAME_MAX, TEXT_MAX } from "@/lib/crm/validation";
import { parseUuid, type Validation } from "@/lib/profile";

export const TASK_STATUSES = ["pendiente", "en_curso", "hecho"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  hecho: "Hecho",
};

export const TASK_VALUES = ["vende", "construye", "mantiene"] as const;
export type TaskValue = (typeof TASK_VALUES)[number];

export const TASK_VALUE_LABEL: Record<TaskValue, string> = {
  vende: "Vende",
  construye: "Construye",
  mantiene: "Mantiene",
};

function parseValueTag(raw: unknown): Validation<TaskValue | null | undefined> {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === "") return { ok: true, value: null };
  const value = TASK_VALUES.find((tag) => tag === raw);
  return value ? { ok: true, value } : { ok: false, error: "Valor de tarea no válido." };
}

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function parseTaskStatus(raw: unknown): TaskStatus | null {
  const value = text(raw);
  return (TASK_STATUSES as readonly string[]).includes(value) ? (value as TaskStatus) : null;
}

function optionalId(raw: unknown, error: string): Validation<string | null> {
  const value = text(raw);
  if (!value) return { ok: true, value: null };
  const id = parseUuid(value);
  return id ? { ok: true, value: id } : { ok: false, error };
}

// Campos editables de una tarea. Los enlaces (contacto, oportunidad) se validan
// aparte con validateTaskLinks: al editar no se envían y no cambian.
export type TaskFields = {
  title: string;
  notes: string | null;
  status: TaskStatus;
  value_tag?: TaskValue | null;
  due_on: string | null;
  assignee_membership_id: string | null;
};

export function validateTask(input: Record<string, unknown>): Validation<TaskFields> {
  const title = text(input.title);
  if (!title) return { ok: false, error: "El título es obligatorio." };
  if (title.length > NAME_MAX) return { ok: false, error: `El título admite hasta ${NAME_MAX} caracteres.` };

  const notes = text(input.notes);
  if (notes.length > TEXT_MAX) return { ok: false, error: `Las notas admiten hasta ${TEXT_MAX} caracteres.` };

  const rawStatus = text(input.status);
  const status = rawStatus ? parseTaskStatus(rawStatus) : "pendiente";
  if (!status) return { ok: false, error: "Estado no válido." };

  const due = text(input.due_on);
  if (due && !isIsoDate(due)) return { ok: false, error: "La fecha no es válida." };

  const assignee = optionalId(input.assignee_membership_id, "Responsable no válido.");
  if (!assignee.ok) return assignee;

  const tag = parseValueTag(input.value_tag);
  if (!tag.ok) return tag;

  return {
    ok: true,
    value: {
      title, notes: notes || null, status, due_on: due || null, assignee_membership_id: assignee.value,
      ...(tag.value === undefined ? {} : { value_tag: tag.value }),
    },
  };
}

export type TaskLinks = { contact_id: string | null; opportunity_id: string | null };

export function validateTaskLinks(input: Record<string, unknown>): Validation<TaskLinks> {
  const contact = optionalId(input.contact_id, "Contacto no válido.");
  if (!contact.ok) return contact;
  const opportunity = optionalId(input.opportunity_id, "Oportunidad no válida.");
  if (!opportunity.ok) return opportunity;
  return { ok: true, value: { contact_id: contact.value, opportunity_id: opportunity.value } };
}
