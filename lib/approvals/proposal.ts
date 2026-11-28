// Lógica pura de la bandeja de Aprobaciones (sin Supabase, se prueba con vitest).

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type DiffRow = {
  field: string;
  before: string;
  after: string;
  changed: boolean;
};

function isObject(v: unknown): v is Record<string, Json | undefined> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function show(v: Json | undefined): string {
  if (v === undefined || v === null) return "—";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

/**
 * Convierte el payload de una propuesta en filas "antes / después".
 * Convención: `{ before: {...}, after: {...} }`. Si el payload no trae
 * `before`/`after`, todo el payload se toma como "después" (campo nuevo).
 */
export function diffPayload(payload: Json): DiffRow[] {
  let before: Record<string, Json | undefined> = {};
  let after: Record<string, Json | undefined> = {};

  if (isObject(payload) && ("before" in payload || "after" in payload)) {
    before = isObject(payload.before) ? payload.before : {};
    after = isObject(payload.after) ? payload.after : {};
  } else if (isObject(payload)) {
    after = payload;
  } else {
    after = { valor: payload };
  }

  const fields = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
  return fields.map((field) => {
    const b = show(before[field]);
    const a = show(after[field]);
    return { field, before: b, after: a, changed: b !== a };
  });
}

/** Errores de `public.decide_change_proposal` traducidos para la pantalla. */
export function decisionErrorMessage(err: { code?: string; message?: string } | null): string {
  switch (err?.code) {
    case "42501":
      return "No tienes permiso para decidir esta propuesta.";
    case "P0002":
      return "Propuesta no encontrada.";
    case "55000":
      return "La propuesta ya fue decidida.";
    case "22023":
      return "Solicitud inválida.";
    default:
      return "No se pudo registrar la decisión. Intenta de nuevo.";
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Valida la entrada del formulario antes de llamar a la RPC. */
export function parseDecision(
  id: unknown,
  decision: unknown,
): { proposalId: string; approve: boolean } | null {
  if (typeof id !== "string" || !UUID_RE.test(id)) return null;
  if (decision === "approve") return { proposalId: id, approve: true };
  if (decision === "reject") return { proposalId: id, approve: false };
  return null;
}
