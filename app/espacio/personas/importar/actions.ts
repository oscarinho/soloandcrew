"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { byoaiError, type ByoaiMode, type ByoaiResult } from "@/lib/byoai/action";
import { extractBlock } from "@/lib/byoai/extract";
import { CSV_MAX_BYTES, parseCsv, type CsvTable } from "@/lib/csv";
import {
  batchKey,
  buildImportRows,
  classifyRows,
  guessMapping,
  parseMapping,
  type ClassifiedRow,
  type ExistingContact,
  type ImportMapping,
  type ImportResult,
  type ImportRow,
  type SkippedRow,
} from "@/lib/crm/import";
import { currentRole } from "@/lib/crm/queries";
import { createClient } from "@/lib/supabase/server";

export type ImportSummary = {
  total: number;
  valid: number;
  toCreate: number;
  duplicatesBase: number;
  duplicatesFile: number;
  skipped: SkippedRow[];
  sample: ClassifiedRow[];
  duplicates: ClassifiedRow[];
};

type FileState = { csv: string; fileName: string; headers: string[]; mapping: ImportMapping };

export type ImportState =
  | { step: "upload"; error?: string }
  | ({ step: "map"; error?: string } & FileState)
  | ({ step: "preview"; summary: ImportSummary; error?: string } & FileState)
  | { step: "done"; result: ImportResult };

const NEXT = "/espacio/personas/importar";
const SHOW_SKIPPED = 20;
const SHOW_DUPLICATES = 20;
const CHUNK = 100;

type Db = Awaited<ReturnType<typeof createClient>>;

// Sesión, workspace y rol. Solo owner y employee importan (la RPC lo vuelve a exigir).
async function session(): Promise<{ supabase: Db; workspaceId: string } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(NEXT)}`);
  const { data } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = data?.[0]?.id;
  if (!workspaceId) redirect("/espacio");
  const role = await currentRole(supabase, workspaceId);
  if (role !== "owner" && role !== "employee") return { error: "Solo el dueño o un empleado pueden importar contactos." };
  return { supabase, workspaceId };
}

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

// Contactos de la base que podrían chocar: mismo correo o mismo nombre exacto.
// Es solo para la vista previa; la RPC compara sin mayúsculas y es la autoridad.
async function loadExisting(supabase: Db, workspaceId: string, rows: ImportRow[]): Promise<ExistingContact[]> {
  const emails = [...new Set(rows.flatMap((r) => (r.email ? [r.email] : [])))];
  const names = [...new Set(rows.map((r) => r.full_name))];
  type Found = { id: string; email: string | null; full_name: string; company_id: string | null };
  const found = new Map<string, Found>();

  const queries = [
    ...chunks(emails).map((c) =>
      supabase.from("contact").select("id, email, full_name, company_id").eq("workspace_id", workspaceId).in("email", c),
    ),
    ...chunks(names).map((c) =>
      supabase
        .from("contact")
        .select("id, email, full_name, company_id")
        .eq("workspace_id", workspaceId)
        .in("full_name", c),
    ),
  ];
  for (const { data } of await Promise.all(queries)) for (const c of data ?? []) found.set(c.id, c);

  const companyIds = [...new Set([...found.values()].flatMap((c) => (c.company_id ? [c.company_id] : [])))];
  const companyName = new Map<string, string>();
  for (const { data } of await Promise.all(
    chunks(companyIds).map((c) => supabase.from("company").select("id, name").in("id", c)),
  )) {
    for (const co of data ?? []) companyName.set(co.id, co.name);
  }

  return [...found.values()].map((c) => ({
    email: c.email,
    full_name: c.full_name,
    company_name: c.company_id ? (companyName.get(c.company_id) ?? null) : null,
  }));
}

function readCsv(formData: FormData): { table: CsvTable; csv: string } | { error: string } {
  const csv = formData.get("csv");
  if (typeof csv !== "string") return { error: "Vuelve a subir el archivo." };
  const parsed = parseCsv(csv);
  if (!parsed.ok) return { error: parsed.error };
  return { table: parsed.value, csv };
}

function fileState(formData: FormData, csv: string, table: CsvTable, mapping: ImportMapping): FileState {
  const fileName = formData.get("file_name");
  return { csv, fileName: typeof fileName === "string" ? fileName : "", headers: table.headers, mapping };
}

async function upload(formData: FormData): Promise<ImportState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { step: "upload", error: "Elige un archivo CSV." };
  if (file.size > CSV_MAX_BYTES) return { step: "upload", error: "El archivo supera el límite de 1 MB." };
  return prepareCsv(await file.text(), file.name);
}

function prepareCsv(csv: string, fileName: string): Extract<ImportState, { step: "upload" | "map" }> {
  const parsed = parseCsv(csv);
  if (!parsed.ok) return { step: "upload", error: parsed.error };
  const { headers } = parsed.value;
  return { step: "map", csv, fileName, headers, mapping: guessMapping(headers) };
}

async function summarize(
  supabase: Db,
  workspaceId: string,
  table: CsvTable,
  mapping: ImportMapping,
): Promise<{ summary: ImportSummary; rows: ImportRow[] }> {
  const { rows, skipped } = buildImportRows(table, mapping);
  const classified = classifyRows(rows, await loadExisting(supabase, workspaceId, rows));
  const duplicates = classified.filter((r) => r.duplicate);
  return {
    rows,
    summary: {
      total: table.rows.length,
      valid: rows.length,
      toCreate: classified.length - duplicates.length,
      duplicatesBase: duplicates.filter((r) => r.duplicate === "base").length,
      duplicatesFile: duplicates.filter((r) => r.duplicate === "archivo").length,
      skipped: skipped.slice(0, SHOW_SKIPPED),
      sample: classified.slice(0, 5),
      duplicates: duplicates.slice(0, SHOW_DUPLICATES),
    },
  };
}

// Un solo paso del asistente: subir → mapear → vista previa → confirmar.
// Cada paso vuelve a leer el CSV del formulario; no se confía en datos derivados del cliente.
export async function importStep(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const intent = formData.get("intent");
  if (intent === "reset") return { step: "upload" };

  const s = await session();
  if ("error" in s) return { step: "upload", error: s.error };
  const { supabase, workspaceId } = s;

  if (intent === "upload") return upload(formData);
  if (intent === "paste") {
    const csv = formData.get("csv");
    return typeof csv === "string" ? prepareCsv(csv, "CSV pegado") : { step: "upload", error: "Pega un CSV." };
  }

  const read = readCsv(formData);
  if ("error" in read) return { step: "upload", error: read.error };
  const { table, csv } = read;

  const mapping = parseMapping(Object.fromEntries(formData.entries()), table.headers.length);
  if (!mapping.ok) {
    return { step: "map", ...fileState(formData, csv, table, guessMapping(table.headers)), error: mapping.error };
  }
  const state = fileState(formData, csv, table, mapping.value);

  if (intent === "back") return { step: "map", ...state };

  const { summary, rows } = await summarize(supabase, workspaceId, table, mapping.value);
  if (intent === "preview") return { step: "preview", ...state, summary };

  if (intent !== "confirm") return { step: "upload", error: "Solicitud inválida." };
  if (rows.length === 0) return { step: "preview", ...state, summary, error: "No hay filas válidas para importar." };

  const { data, error } = await supabase.rpc("import_contacts", {
    p_workspace: workspaceId,
    p_batch_key: await batchKey(rows),
    p_rows: rows,
  });
  if (error || !data) {
    return { step: "preview", ...state, summary, error: "No se pudo importar. Revisa el archivo o tus permisos." };
  }
  revalidatePath("/espacio/personas", "layout");
  return { step: "done", result: data as ImportResult };
}


export async function prepareContactsFromAi(
  pasted: string, mode: ByoaiMode,
): Promise<ByoaiResult<Extract<ImportState, { step: "map" }>>> {
  if (mode !== "preview" && mode !== "confirm") return byoaiError("Solicitud inválida.");
  const s = await session();
  if ("error" in s) return byoaiError(s.error);
  const block = extractBlock(pasted, "contacts_csv");
  if (!block.ok) return byoaiError(block.error);
  const state = prepareCsv(block.value, "CSV de tu IA");
  if (state.step !== "map") return byoaiError(state.error ?? "Pega un CSV.");
  return { stage: mode === "preview" ? "preview" : "done", data: state };
}
