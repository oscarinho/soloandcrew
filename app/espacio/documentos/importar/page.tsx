import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { documentContext, visibleDocuments } from "@/lib/documentos/context";
import { buildDocumentTree } from "@/lib/documentos/tree";
import { documentTitle } from "@/lib/documentos/validation";
import { ImportWizard } from "./wizard";

export default async function ImportMarkdownPage() {
  const context = await documentContext();
  const rows = context?.edit ? await visibleDocuments(context, { query: "", includeArchived: false }) : [];
  const parents: { id: string; label: string }[] = [];
  function add(nodes: ReturnType<typeof buildDocumentTree<typeof rows[number]>>, depth = 0) {
    for (const node of nodes) {
      parents.push({ id: node.id, label: "· ".repeat(depth) + documentTitle(node.title) });
      add(node.children, depth + 1);
    }
  }
  add(buildDocumentTree(rows));
  return (
    <div className="legacy-page">
      <Link href="/espacio/documentos">← Documentos</Link>
      <PageHeader title="Importar Markdown" />
      {context?.edit && (context.manage || parents.length) ? (
        <ImportWizard workspaceId={context.workspaceId} parents={parents} canImportRoot={context.manage} />
      ) : <p>Tu sesión necesita permiso para crear documentos.</p>}
    </div>
  );
}
