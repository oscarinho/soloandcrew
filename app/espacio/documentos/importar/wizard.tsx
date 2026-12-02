"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { BlockNoteEditor } from "@blocknote/core";
import { Button } from "@/components/ui/button";
import { documentTitle } from "@/lib/documentos/validation";
import { planMarkdown, markdownSources, readMarkdownFiles, type MarkdownSources } from "@/lib/markdown-io/import";
import { stripNotionId } from "@/lib/markdown-io/notion";
import { importLevels, type ImportNode, type Origin } from "@/lib/markdown-io/tree";
import { CsvContacts, CsvTasks } from "./csv";
import { prepareNode, runImport, type Report } from "./run-import";

type CsvMode = "" | "contacts" | "tasks" | "table";

function PreviewTree({ nodes }: { nodes: ImportNode[] }) {
  return (
    <ul className="list-disc ps-5">
      {nodes.map((node) => (
        <li key={node.key}>
          {documentTitle(node.title)}
          {node.children.length > 0 && <PreviewTree nodes={node.children} />}
        </li>
      ))}
    </ul>
  );
}

export function ImportWizard({ workspaceId, parents, canImportRoot }: {
  workspaceId: string; parents: { id: string; label: string }[]; canImportRoot: boolean;
}) {
  const [loaded, setLoaded] = useState<{ source: MarkdownSources; editor: BlockNoteEditor }>();
  const [origin, setOrigin] = useState<Origin>("obsidian");
  const [modes, setModes] = useState<Record<string, CsvMode>>({});
  const [parent, setParent] = useState(canImportRoot ? "" : parents[0]?.id ?? "");
  const [update, setUpdate] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report>();

  const preview = useMemo(() => {
    if (!loaded) return;
    const { source, editor } = loaded;
    const tables = origin === "notion" ? Object.keys(modes).filter((path) => modes[path] === "table") : [];
    const plan = planMarkdown(source, origin, tables);
    const warnings = [...source.warnings];
    const unresolved: string[] = [];
    const used = new Set<string>();
    const sampleId = "00000000-0000-4000-8000-000000000000";
    for (const node of importLevels(plan.roots).flat()) {
      const result = prepareNode(editor, source, plan, node,
        () => "/espacio/documentos/" + sampleId, () => "/espacio/documentos/importar/adjuntos/" + sampleId);
      if ("error" in result) warnings.push(node.title + " · " + result.error);
      else {
        warnings.push(...result.warnings.map((message) => node.title + " · " + message));
        unresolved.push(...result.unresolved.map((target) => node.title + " · " + target));
        result.used.forEach((path) => used.add(path));
      }
    }
    return { plan, warnings, unresolved, used };
  }, [loaded, modes, origin]);

  async function load(files: File[]) {
    setReport(undefined);
    setLoaded(undefined);
    setModes({});
    setError("");
    if (!files.length) return;
    setBusy("Leyendo archivos…");
    try {
      const [entries, { BlockNoteEditor }] = await Promise.all([readMarkdownFiles(files), import("@blocknote/core")]);
      const source = markdownSources(entries);
      setOrigin(source.csvs.size || [...entries.keys()].some((path) => / [a-f0-9]{32}(?:[/.]|$)/i.test(path)) ? "notion" : "obsidian");
      setLoaded({ source, editor: BlockNoteEditor.create() });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudieron leer los archivos.");
    } finally {
      setBusy("");
    }
  }

  async function confirm() {
    if (!loaded || !preview || busy) return;
    setBusy("Preparando la importación…");
    setError("");
    try {
      setReport(await runImport({
        ...loaded, plan: preview.plan, workspaceId, selectedParent: parent || null, update, progress: setBusy,
      }));
    } catch {
      setError("No se pudo confirmar la importación. Revisa el árbol de Documentos antes de reintentar.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="space-y-4">
      <label className="field-stack">
        ZIP o archivos Markdown
        <input type="file" multiple disabled={Boolean(busy)} onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void load(files);
        }} />
      </label>
      <p>Los adjuntos SVG y HTML se omiten.</p>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      {loaded && preview && !report && <>
        <fieldset disabled={Boolean(busy)} className="space-y-3">
          <label className="field-stack">
            Formato
            <select value={origin} onChange={(event) => setOrigin(event.target.value === "notion" ? "notion" : "obsidian")}>
              <option value="obsidian">Obsidian / Markdown</option>
              <option value="notion">Notion</option>
            </select>
          </label>
          {origin === "notion" && [...loaded.source.csvs].map(([path, csv]) => (
            <div key={path} className="space-y-2 rounded-card border border-border p-4">
              <label className="field-stack">
                {stripNotionId(path.split("/").at(-1)!)}
                <select value={modes[path] ?? ""} onChange={(event) => setModes({ ...modes, [path]: event.target.value as CsvMode })}>
                  <option value="">Omitir CSV</option>
                  <option value="contacts">Contactos</option>
                  <option value="tasks">Tareas</option>
                  <option value="table">Tabla en un documento</option>
                </select>
              </label>
              {modes[path] === "contacts" && <CsvContacts csv={csv} name={path} />}
              {modes[path] === "tasks" && <CsvTasks csv={csv} />}
            </div>
          ))}
          <h2>Vista previa</h2>
          <p>{loaded.source.notes.size} notas · {preview.used.size} adjuntos vinculados de {loaded.source.attachments.size} compatibles · {preview.unresolved.length} enlaces sin resolver</p>
          {preview.plan.roots.length ? <PreviewTree nodes={preview.plan.roots} /> : <p>El árbol todavía no tiene documentos para importar.</p>}
          {[["Enlaces sin resolver", preview.unresolved], ["Avisos", preview.warnings]].map(([label, items]) =>
            items.length > 0 && Array.isArray(items) && (
              <details key={String(label)}>
                <summary>{label} ({items.length})</summary>
                <ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
              </details>
            ))}
          <label className="field-stack">
            Crear dentro de…
            <select value={parent} onChange={(event) => setParent(event.target.value)}>
              {canImportRoot && <option value="">Raíz de Documentos</option>}
              {parents.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label><input type="checkbox" checked={update} onChange={(event) => setUpdate(event.target.checked)} /> Actualizar los existentes</label>
        </fieldset>
        <Button type="button" onClick={confirm} disabled={Boolean(busy) || !preview.plan.roots.length}>Importar documentos</Button>
      </>}
      {report && <div className="space-y-2" role="status">
        <h2>Importación terminada</h2>
        <p>{report.results.filter(({ status }) => status === "created").length} creados · {report.results.filter(({ status }) => status === "updated").length} actualizados · {report.results.filter(({ status }) => status === "skipped").length} omitidos</p>
        <ul>{report.results.flatMap((row) => row.reason ? [<li key={row.key}>{row.key} · {row.reason}</li>] : [])}</ul>
        {!!report.warnings.length && <details>
          <summary>Avisos ({report.warnings.length})</summary>
          <ul>{report.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>
        </details>}
        <Link href={report.parentId ? "/espacio/documentos/" + report.parentId : "/espacio/documentos"}>
          {report.parentId ? "Abrir documento padre" : "Ver árbol de Documentos"}
        </Link>
        <div><Button type="button" variant="secondary" onClick={() => setReport(undefined)}>Volver a la vista previa</Button></div>
      </div>}
    </section>
  );
}
