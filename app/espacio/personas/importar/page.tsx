import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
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
  const { data: workspaces } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = workspaces?.[0]?.id;
  if (!workspaceId) return <p>Todavía no perteneces a ningún espacio.</p>;

  const role = await currentRole(supabase, workspaceId);
  if (role !== "owner" && role !== "employee") {
    return <p>Solo el dueño o un empleado pueden importar contactos.</p>;
  }
  return <ImportWizard />;
}
