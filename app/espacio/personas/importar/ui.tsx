"use client";

import { PromptPanel } from "@/components/byoai/prompt-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Table } from "@/components/ui/table";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { CSV_MAX_ROWS } from "@/lib/csv";
import { IMPORT_FIELD_LABEL, IMPORT_FIELDS, type ClassifiedRow, type ImportMapping } from "@/lib/crm/import";
import { importStep, prepareContactsFromAi, type ImportState } from "./actions";

const DUPLICATE_LABEL = { base: "Ya existe", archivo: "Repetido en el archivo" } as const;

function Hidden({ csv, fileName, mapping }: { csv: string; fileName: string; mapping?: ImportMapping }) {
  return (
    <>
      <textarea name="csv" defaultValue={csv} hidden readOnly />
      <input type="hidden" name="file_name" value={fileName} />
      {mapping &&
        IMPORT_FIELDS.map((f) => (
          <input key={f} type="hidden" name={`map_${f}`} value={mapping[f] === null ? "" : String(mapping[f])} />
        ))}
    </>
  );
}

function ErrorText({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="notice-error">
      {error}
    </p>
  ) : null;
}

function RowsTable({ rows }: { rows: ClassifiedRow[] }) {
  return (
    <Table className="min-w-xl">
      <thead>
        <tr>
          <th>Nombre</th>
          <th>Correo</th>
          <th>Teléfono</th>
          <th>Empresa</th>
          <th>Fuente</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td>{r.full_name}</td>
            <td>{r.email ?? "—"}</td>
            <td>{r.phone ?? "—"}</td>
            <td>{r.company ?? "—"}</td>
            <td>{r.source ?? "—"}</td>
            <td>{r.duplicate ? DUPLICATE_LABEL[r.duplicate] : "Nuevo"}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

type MapStep = Extract<ImportState, { step: "map" }>;

export function ImportWizard({ context }: { context: string }) {
  const [method, setMethod] = useState<"upload" | "paste">("upload");
  const [state, action, pending] = useActionState<ImportState, FormData | MapStep>(
    (previous, input) => input instanceof FormData ? importStep(previous, input) : Promise.resolve(input),
    { step: "upload" },
  );

  if (state.step === "done") {
    const r = state.result;
    return (
      <Card className="max-w-3xl space-y-3" role="status">
        <h2>Importación terminada</h2>
        {r.already_imported ? (
          <p>
            Este archivo ya se había importado: no se creó nada nuevo. En su momento se crearon {r.created_count} de{" "}
            {r.row_count} contactos.
          </p>
        ) : (
          <p>
            Se crearon {r.created_count} de {r.row_count} contactos
            {r.duplicate_count > 0 ? ` (${r.duplicate_count} duplicados omitidos)` : ""}
            {r.companies_created ? ` y ${r.companies_created} empresas nuevas` : ""}.
          </p>
        )}
        <form action={action} className="flex flex-wrap items-center gap-3">
          <Link href="/espacio/personas">Ver contactos</Link>
          <Button type="submit" variant="secondary" name="intent" value="reset">
            Importar otro archivo
          </Button>
        </form>
      </Card>
    );
  }

  if (state.step === "upload") {
    return (
      <div className="max-w-3xl space-y-4">
        <div className="flex flex-wrap gap-2" aria-label="Origen del CSV">
          <Button type="button" variant="secondary" aria-pressed={method === "upload"} disabled={pending}
            onClick={() => setMethod("upload")}>Subir archivo</Button>
          <Button type="button" variant="secondary" aria-pressed={method === "paste"} disabled={pending}
            onClick={() => setMethod("paste")}>Pegar CSV</Button>
        </div>
        <form action={action} className="form-card">
          <h2>{method === "upload" ? "1. Sube el archivo" : "1. Pega el CSV"}</h2>
          <p>
            CSV separado por comas o punto y coma, con los nombres de las columnas en la primera fila. Máximo 1 MB y{" "}
            {CSV_MAX_ROWS} filas. Sirve el que exporta Notion u otro CRM.
          </p>
          <ErrorText error={state.error} />
          {method === "upload" ? (
            <label className="field-stack max-w-sm">
              Archivo
              <Input className="file:mr-3 file:font-semibold" name="file" type="file" accept=".csv,text/csv" required />
            </label>
          ) : (
            <label className="field-stack">
              CSV
              <Textarea name="csv" rows={6} required />
            </label>
          )}
          <Button type="submit" className="justify-self-start" name="intent" value={method} disabled={pending}>
            {pending ? "Leyendo…" : "Continuar"}
          </Button>
        </form>
        <PromptPanel
          module="personas"
          context={context}
          action={prepareContactsFromAi}
          confirmLabel="Elegir columnas"
          renderPreview={({ csv }) => <pre className="max-h-64 overflow-auto whitespace-pre-wrap">{csv}</pre>}
          onDone={(mapping) => startTransition(() => action(mapping))}
        />
      </div>
    );
  }

  if (state.step === "map") {
    return (
      <form action={action} className="form-card max-w-3xl">
        <h2>2. Elige las columnas</h2>
        <p>
          Archivo: {state.fileName || "sin nombre"} · {state.headers.length} columnas.
        </p>
        <ErrorText error={state.error} />
        <Hidden csv={state.csv} fileName={state.fileName} />
        {IMPORT_FIELDS.map((f) => (
          <label key={f} className="field-stack max-w-sm">
            {IMPORT_FIELD_LABEL[f]}
            {f === "full_name" ? " (obligatorio)" : ""}
            <Select name={`map_${f}`} defaultValue={state.mapping[f] === null ? "" : String(state.mapping[f])}>
              <option value="">No importar</option>
              {state.headers.map((h, i) => (
                <option key={i} value={String(i)}>
                  {h || `Columna ${i + 1}`}
                </option>
              ))}
            </Select>
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="intent" value="preview" disabled={pending}>
            {pending ? "Revisando…" : "Ver vista previa"}
          </Button>
          <Button type="submit" variant="secondary" name="intent" value="reset">
            Cambiar archivo
          </Button>
        </div>
      </form>
    );
  }

  const s = state.summary;
  return (
    <form action={action} className="form-card max-w-3xl">
      <h2>3. Vista previa</h2>
      <ErrorText error={state.error} />
      <Hidden csv={state.csv} fileName={state.fileName} mapping={state.mapping} />
      <ul>
        <li>Filas en el archivo: {s.total}</li>
        <li>Se crearán: {s.toCreate}</li>
        <li>Ya existen en Personas: {s.duplicatesBase}</li>
        <li>Repetidos dentro del archivo: {s.duplicatesFile}</li>
        <li>Filas con errores (se omiten): {s.total - s.valid}</li>
      </ul>

      <h3>Primeras filas</h3>
      {s.sample.length > 0 ? <RowsTable rows={s.sample} /> : <p>No hay filas válidas.</p>}

      {s.duplicates.length > 0 && (
        <>
          <h3>Duplicados probables (no se crearán)</h3>
          <p>Mismo correo, o mismo nombre y empresa.</p>
          <RowsTable rows={s.duplicates} />
        </>
      )}

      {s.skipped.length > 0 && (
        <>
          <h3>Filas con errores</h3>
          <ul>
            {s.skipped.map((k) => (
              <li key={k.line}>
                Fila {k.line}: {k.error}
              </li>
            ))}
          </ul>
        </>
      )}

      <p>Los contactos que ya existen no se modifican. Las empresas que falten se crean por nombre.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" name="intent" value="confirm" disabled={pending || s.valid === 0}>
          {pending ? "Importando…" : `Importar ${s.toCreate} contactos`}
        </Button>
        <Button type="submit" variant="secondary" name="intent" value="back">
          Cambiar columnas
        </Button>
      </div>
    </form>
  );
}
