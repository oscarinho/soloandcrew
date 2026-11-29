"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CSV_MAX_ROWS } from "@/lib/csv";
import { IMPORT_FIELD_LABEL, IMPORT_FIELDS, type ClassifiedRow, type ImportMapping } from "@/lib/crm/import";
import { importStep, type ImportState } from "./actions";

const box = { border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem", maxWidth: 720 };
const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem", maxWidth: 360 };
const cell = { borderTop: "1px solid #eee", padding: "0.25rem 0.5rem", verticalAlign: "top" as const };
const actions = { display: "flex", gap: "1rem", alignItems: "center" };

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
    <p role="alert" style={{ color: "#b00" }}>
      {error}
    </p>
  ) : null;
}

function RowsTable({ rows }: { rows: ClassifiedRow[] }) {
  return (
    <table style={{ borderCollapse: "collapse", width: "100%", marginBottom: "1rem" }}>
      <thead>
        <tr style={{ textAlign: "left" }}>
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
            <td style={cell}>{r.full_name}</td>
            <td style={cell}>{r.email ?? "—"}</td>
            <td style={cell}>{r.phone ?? "—"}</td>
            <td style={cell}>{r.company ?? "—"}</td>
            <td style={cell}>{r.source ?? "—"}</td>
            <td style={cell}>{r.duplicate ? DUPLICATE_LABEL[r.duplicate] : "Nuevo"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ImportWizard() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importStep, { step: "upload" });

  if (state.step === "done") {
    const r = state.result;
    return (
      <div style={box} role="status">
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
        <form action={action} style={actions}>
          <Link href="/espacio/personas">Ver contactos</Link>
          <button type="submit" name="intent" value="reset">
            Importar otro archivo
          </button>
        </form>
      </div>
    );
  }

  if (state.step === "upload") {
    return (
      <form action={action} style={box}>
        <h2>1. Sube el archivo</h2>
        <p>
          CSV separado por comas o punto y coma, con los nombres de las columnas en la primera fila. Máximo 1 MB y{" "}
          {CSV_MAX_ROWS} filas. Sirve el que exporta Notion u otro CRM.
        </p>
        <ErrorText error={state.error} />
        <label style={field}>
          Archivo
          <input name="file" type="file" accept=".csv,text/csv" required />
        </label>
        <button type="submit" name="intent" value="upload" disabled={pending}>
          {pending ? "Leyendo…" : "Continuar"}
        </button>
      </form>
    );
  }

  if (state.step === "map") {
    return (
      <form action={action} style={box}>
        <h2>2. Elige las columnas</h2>
        <p>
          Archivo: {state.fileName || "sin nombre"} · {state.headers.length} columnas.
        </p>
        <ErrorText error={state.error} />
        <Hidden csv={state.csv} fileName={state.fileName} />
        {IMPORT_FIELDS.map((f) => (
          <label key={f} style={field}>
            {IMPORT_FIELD_LABEL[f]}
            {f === "full_name" ? " (obligatorio)" : ""}
            <select name={`map_${f}`} defaultValue={state.mapping[f] === null ? "" : String(state.mapping[f])}>
              <option value="">No importar</option>
              {state.headers.map((h, i) => (
                <option key={i} value={String(i)}>
                  {h || `Columna ${i + 1}`}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div style={actions}>
          <button type="submit" name="intent" value="preview" disabled={pending}>
            {pending ? "Revisando…" : "Ver vista previa"}
          </button>
          <button type="submit" name="intent" value="reset">
            Cambiar archivo
          </button>
        </div>
      </form>
    );
  }

  const s = state.summary;
  return (
    <form action={action} style={box}>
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
      <div style={actions}>
        <button type="submit" name="intent" value="confirm" disabled={pending || s.valid === 0}>
          {pending ? "Importando…" : `Importar ${s.toCreate} contactos`}
        </button>
        <button type="submit" name="intent" value="back">
          Cambiar columnas
        </button>
      </div>
    </form>
  );
}
