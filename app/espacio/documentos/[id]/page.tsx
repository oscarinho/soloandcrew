import Link from "next/link";
import { notFound } from "next/navigation";
import { documentContext, visibleDocuments } from "@/lib/documentos/context";
import { documentTrail } from "@/lib/documentos/tree";
import { documentTitle, isDocumentId } from "@/lib/documentos/validation";
import { moduleLink } from "@/lib/modules/documentos";
import { MarkdownExport } from "../importar/export-buttons";
import { DocumentEditorLoader } from "./editor-loader";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isDocumentId(id)) notFound();
  const context = await documentContext();
  if (!context) notFound();
  const { data, error } = await context.supabase.from("doc").select("id,title,icon,tags,content,version,archived_at")
    .eq("workspace_id", context.workspaceId).eq("id", id).maybeSingle();
  if (error) throw new Error("No se pudo cargar el documento.");
  if (!data) notFound();

  const nodes = await visibleDocuments(context);
  const trail = documentTrail(nodes, id);
  const children = nodes.filter((node) => node.parent_id === id && !node.archived_at);

  return (
    <div className="legacy-page">
      <nav aria-label="Ruta del documento" className="flex flex-wrap gap-3 text-sm">
        <Link href="/espacio">← Mi espacio</Link>
        <Link href={moduleLink.href}>Documentos</Link>
        {trail.slice(0, -1).map((parent) => (
          <Link key={parent.id} href={`${moduleLink.href}/${parent.id}`}>{documentTitle(parent.title)}</Link>
        ))}
        <span aria-current="page">{documentTitle(data.title)}</span>
      </nav>
      <MarkdownExport document={data} />
      <DocumentEditorLoader key={id} document={data} editable={context.edit} canDelete={context.manage} />
      {children.length > 0 && (
        <section>
          <h2>Subdocumentos</h2>
          <ul>{children.map((child) => (
            <li key={child.id}><Link href={`${moduleLink.href}/${child.id}`}>{documentTitle(child.title)}</Link></li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
