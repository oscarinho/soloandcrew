import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { workspacePromptContext } from "@/lib/byoai/workspace-context";
import { currentRole } from "@/lib/crm/queries";
import { createClient } from "@/lib/supabase/server";
import { ImportWizard } from "./ui";

// I1 — Importar contactos desde CSV: subir, mapear columnas, vista previa y confirmar.
export default function ImportarPage() {
  return (
    <section>
      <PageHeader
        title="Importar contactos"
        actions={<Link href="/espacio/personas">« Personas</Link>}
      />
      <Suspense fallback={<p>Cargando…</p>}>
        <Importar />
      </Suspense>
    </section>
  );
}

async function Importar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/espacio/personas/importar")}`);
  const { data: workspaces } = await supabase.from("workspace").select("id, name").order("created_at").limit(1);
  const workspace = workspaces?.[0];
  if (!workspace) return <p>Todavía no perteneces a ningún espacio.</p>;

  const role = await currentRole(supabase, workspace.id);
  if (role !== "owner" && role !== "employee") {
    return <p>Solo el dueño o un empleado pueden importar contactos.</p>;
  }
  return <ImportWizard context={await workspacePromptContext(supabase, workspace)} />;
}
