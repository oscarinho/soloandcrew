"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { importStep, type ImportState } from "@/app/espacio/personas/importar/actions";
import { importTasksFromAi } from "@/app/espacio/tareas/actions";
import { IMPORT_FIELDS, IMPORT_FIELD_LABEL } from "@/lib/crm/import";
import { parseTasks, type ParsedTasks } from "@/lib/byoai/formats/tasks";
import { parseCsv } from "@/lib/csv";
import { Button } from "@/components/ui/button";

export function CsvContacts({ csv, name }: { csv: string; name: string }) {
  const [state, action, busy] = useActionState(importStep, { step: "upload" } as ImportState);
  if (state.step === "done") return <p role="status">{state.result.created_count} contactos creados. <Link href="/espacio/personas">Ver contactos</Link></p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="csv" value={csv} />
      <input type="hidden" name="file_name" value={name} />
      {state.error && <p role="alert">{state.error}</p>}
      {state.step === "upload" && <Button type="submit" name="intent" value="paste" disabled={busy}>Elegir columnas de Contactos</Button>}
      {state.step === "map" && <>
        {IMPORT_FIELDS.map((field) => (
          <label key={field} className="field-stack">
            {IMPORT_FIELD_LABEL[field]}{field === "full_name" && " (obligatorio)"}
            <select name={"map_" + field} defaultValue={state.mapping[field] ?? ""} disabled={busy}>
              <option value="">Omitir columna</option>
              {state.headers.map((header, i) => <option key={i} value={i}>{header || "Columna " + (i + 1)}</option>)}
            </select>
          </label>
        ))}
        <Button type="submit" name="intent" value="preview" disabled={busy}>Revisar contactos</Button>
      </>}
      {state.step === "preview" && <>
        {IMPORT_FIELDS.map((field) => <input key={field} type="hidden" name={"map_" + field} value={state.mapping[field] ?? ""} />)}
        <p>{state.summary.toCreate} por crear · {state.summary.duplicatesBase + state.summary.duplicatesFile} duplicados · {state.summary.total - state.summary.valid} inválidos</p>
        <ul>{state.summary.sample.map((row, i) => <li key={i}>{row.full_name}</li>)}</ul>
        <ul>{state.summary.skipped.map((row) => <li key={row.line}>Fila {row.line} · {row.error}</li>)}</ul>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="intent" value="confirm" disabled={busy || !state.summary.valid}>Confirmar contactos</Button>
          <Button type="submit" name="intent" value="back" variant="secondary" disabled={busy}>Cambiar columnas</Button>
        </div>
      </>}
    </form>
  );
}

const taskFields = [
  { label: "Título", aliases: /^(t[ií]tulo|nombre|name|title|task|tarea)$/i },
  { label: "Fecha (AAAA-MM-DD)", aliases: /^(fecha|date|due date|vencimiento)$/i },
  { label: "Notas", aliases: /^(notas|notes|descripci[oó]n|description)$/i },
  { label: "Valor", aliases: /^(valor|value)$/i },
];

export function CsvTasks({ csv }: { csv: string }) {
  const table = parseCsv(csv, { maxRows: 100 });
  const [preview, setPreview] = useState<{ payload: string; parsed: ParsedTasks }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!table.ok) return <p role="alert">{table.error}</p>;

  function check(form: FormData) {
    if (!table.ok) return;
    const columns = taskFields.map((_, i) => Number(form.get(String(i)) ?? -1));
    const payload = JSON.stringify(table.value.rows.map((row) => {
      const [title, due_on, notes, value] = columns.map((column) => row[column] ?? "");
      return { title, due_on, notes, value };
    }));
    setPreview({ payload, parsed: parseTasks(payload) });
    setMessage(payload.length > 100_000 ? "El flujo de tareas admite hasta 100 000 caracteres." : "");
  }

  async function confirm() {
    if (!preview || busy || done) return;
    setBusy(true);
    try {
      const result = await importTasksFromAi(preview.payload, "confirm");
      if (result.stage === "done") {
        setDone(true);
        setMessage(result.message ?? "Tareas importadas.");
      } else if ("error" in result) {
        setMessage(result.error);
      }
    } catch {
      setMessage("No se pudo confirmar la creación de las tareas. Revisa la lista de tareas.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {message && <p role="status">{message}</p>}
      {done ? <Link href="/espacio/tareas">Ver tareas</Link> : <>
        <form action={check} className="space-y-2">
          {taskFields.map(({ label, aliases }, i) => (
            <label key={label} className="field-stack">
              {label}{i === 0 && " (obligatorio)"}
              <select name={String(i)} defaultValue={table.value.headers.findIndex((header) => aliases.test(header.trim()))}
                disabled={busy} onChange={() => { setPreview(undefined); setMessage(""); }}>
                <option value="-1">Omitir columna</option>
                {table.value.headers.map((header, index) => <option key={index} value={index}>{header}</option>)}
              </select>
            </label>
          ))}
          <Button type="submit" disabled={busy}>Revisar tareas</Button>
        </form>
        {preview && <>
          {preview.parsed.error && <p role="alert">{preview.parsed.error}</p>}
          <p>{preview.parsed.rows.length} tareas válidas · {preview.parsed.skipped.length} omitidas</p>
          <ul>{preview.parsed.rows.slice(0, 5).map((row) => <li key={row.line}>{row.title}</li>)}</ul>
          <ul>{preview.parsed.skipped.slice(0, 20).map((row) => <li key={row.line}>Fila {row.line + 1} · {row.error}</li>)}</ul>
          <Button type="button" disabled={busy || !preview.parsed.rows.length || preview.payload.length > 100_000} onClick={confirm}>Confirmar tareas</Button>
        </>}
      </>}
    </div>
  );
}
