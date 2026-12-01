"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/input";
import { plannedLabel } from "@/lib/content/time";
import { CHANNEL_LABEL } from "@/lib/content/validation";
import { importPiecesFromJson } from "./actions";

type Company = { id: string; name: string };
type Result = Awaited<ReturnType<typeof importPiecesFromJson>>;

export function ImportJsonDialog({ companies }: { companies?: Company[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild><Button type="button" variant="secondary">Importar JSON</Button></DialogTrigger>
      <DialogContent className="max-w-xl" title="Importar JSON" description="Revisa las piezas que se guardarán como borradores.">
        <ImportForm companies={companies} />
      </DialogContent>
    </Dialog>
  );
}

function ImportForm({ companies }: { companies?: Company[] }) {
  const [pasted, setPasted] = useState("");
  const [companyId, setCompanyId] = useState(companies?.[0]?.id ?? "");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const mode = result?.stage === "preview" && result.rows.length ? "confirm" : "preview";
    setPending(true);
    try {
      setResult(await importPiecesFromJson(pasted, mode, companyId));
    } catch {
      setResult({ stage: "error", error: "No se pudo completar la importación." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      {result?.stage !== "saved" && (
        <>
          {companies && (
            <label className="field-stack">
              Empresa
              <Select value={companyId} disabled={pending} onChange={(event) => {
                setCompanyId(event.currentTarget.value);
                setResult(null);
              }}>
                {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
              </Select>
            </label>
          )}
          <label className="field-stack">
            JSON de Claude o ChatGPT
            <small>Pega un lote con versión 1 o un objeto de pieza. Usa el slug del perfil en el campo brand.</small>
            <Textarea rows={8} value={pasted} disabled={pending} onChange={(event) => {
              setPasted(event.currentTarget.value);
              setResult(null);
            }} />
          </label>
        </>
      )}
      {result?.stage === "error" && <p role="alert">{result.error}</p>}
      {result?.stage === "preview" && (
        <ul className="space-y-3" aria-label="Vista previa">
          {result.rows.map((row) => (
            <li key={row.index}>
              <strong>{row.index + 1}. {row.title}</strong>
              <p>{row.brand} · {CHANNEL_LABEL[row.channel]} · {plannedLabel(row.planned_for, row.timezone) ?? "Sin fecha"}</p>
              <p className="whitespace-pre-wrap break-words">{row.excerpt}</p>
            </li>
          ))}
        </ul>
      )}
      {result?.stage === "saved" && (
        <p role="status">{result.created} piezas creadas, {result.skipped.length} omitidas.</p>
      )}
      {result && result.stage !== "error" && result.skipped.length > 0 && (
        <ul className="space-y-1" aria-label="Piezas omitidas">
          {result.skipped.map(({ index, error }) => <li key={index}>Pieza {index + 1}: {error}</li>)}
        </ul>
      )}
      {result?.stage !== "saved" && (
        <Button type="submit" disabled={pending || !pasted.trim()}>
          {result?.stage === "preview" && result.rows.length ? "Guardar borradores" : "Revisar"}
        </Button>
      )}
    </form>
  );
}
