import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { documentContext, visibleDocuments } from "@/lib/documentos/context";
import { normalizeDocumentSearch } from "@/lib/documentos/search";
import { buildDocumentTree } from "@/lib/documentos/tree";
import { documentTitle } from "@/lib/documentos/validation";
import { moduleLink } from "@/lib/modules/documentos";
import { MarkdownExport } from "./importar/export-buttons";
import { NewDocument } from "./new-document";

type Tree = ReturnType<typeof buildDocumentTree<Awaited<ReturnType<typeof visibleDocuments>>[number]>>;

function DocumentTree({ nodes }: { nodes: Tree }) {
  return (
    <ul className="list-disc ps-5">
      {nodes.map((node) => (
        <li key={node.id}>
          <Link href={`${moduleLink.href}/${node.id}`}>{node.icon && `${node.icon} `}{documentTitle(node.title)}</Link>
          {node.archived_at && " · Archivado"}
          {node.children.length > 0 && <DocumentTree nodes={node.children} />}
        </li>
      ))}
    </ul>
  );
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ q?: string; etiqueta?: string; archivados?: string }> }) {
  const [context, params] = await Promise.all([documentContext(), searchParams]);
  if (!context) return null;
  const query = normalizeDocumentSearch(typeof params.q === "string" ? params.q : "");
  const tag = typeof params.etiqueta === "string" ? params.etiqueta.trim().toLowerCase() : "";
  const includeArchived = params.archivados === "1";
  const documents = await visibleDocuments(context, { query: "", includeArchived });
  const tags = [...new Set(documents.flatMap((row) => row.tags))].sort((a, b) => a.localeCompare(b, "es"));
  const filtered = query || tag ? (query ? await visibleDocuments(context, { query, includeArchived }) : documents)
    .filter((row) => !tag || row.tags.includes(tag)) : null;

  return (
    <div className="legacy-page">
      <Link href="/espacio">← Mi espacio</Link>
      <PageHeader title="Documentos" />
      <div className="flex flex-wrap items-start gap-2">
        {context.edit && <Link href="/espacio/documentos/importar" className="button-link">Importar</Link>}
        <MarkdownExport workspaceId={context.workspaceId} />
      </div>
      <div className="flex flex-wrap gap-6">
        <aside className="w-full max-w-sm space-y-3 rounded-card border border-border bg-card p-4 wrap-anywhere shadow-card sm:w-64">
          <h2>Árbol de documentos</h2>
          {context.manage && <NewDocument parentId={null} />}
          {documents.length > 0 ? <DocumentTree nodes={buildDocumentTree(documents)} /> : <p>No hay documentos disponibles.</p>}
        </aside>
        <section aria-label="Buscar documentos" className="min-w-0 flex-[1_1_20rem] space-y-4">
          <form action={moduleLink.href} className="flex flex-wrap items-end gap-3 rounded-card border border-border bg-card p-4">
            <label className="grid gap-1.5 text-sm font-medium">Buscar <input type="search" name="q" defaultValue={query} maxLength={250} /></label>
            <label className="grid gap-1.5 text-sm font-medium">Etiqueta
              <select name="etiqueta" defaultValue={tag}>
                <option value="">Todas</option>
                {tag && !tags.includes(tag) && <option value={tag}>{tag}</option>}
                {tags.map((label) => <option key={label} value={label}>{label}</option>)}
              </select>
            </label>
            <label><input type="checkbox" name="archivados" value="1" defaultChecked={includeArchived} /> Mostrar archivados</label>
            <button>Filtrar</button>
          </form>
          {filtered && (
            <>
              <h2>Resultados</h2>
              {filtered.length > 0 ? <DocumentTree nodes={buildDocumentTree(filtered)} /> : <p role="status">No se encontraron documentos.</p>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
