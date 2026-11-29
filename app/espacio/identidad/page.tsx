import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { captureChecklist } from "@/lib/identidad/checklist";
import { getIdentityContext } from "@/lib/identidad/context";
import { IdentityConsent } from "./consent";
import { IdentityItem } from "./item";
import { IdentityUpload } from "./upload-form";

const sections = [
  { kind: "photo", title: "Fotos" },
  { kind: "video", title: "Videos" },
  { kind: "voice", title: "Voz" },
] as const;

const purposes = [
  { purpose: "avatar_visual", title: "Avatar visual", description: "Autoriza usar tus fotos y videos para crear una representación digital de tu imagen." },
  { purpose: "voice_clone", title: "Clonación de voz", description: "Autoriza usar tus muestras para crear una voz sintética que suene como la tuya." },
  { purpose: "reference_only", title: "Solo referencia", description: "Autoriza consultar el material como referencia para una tarea." },
] as const;

const dateFormat = new Intl.DateTimeFormat("es-EC", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Guayaquil",
});

export default async function IdentityPage() {
  const context = await getIdentityContext();
  const back = <Link href="/espacio">← Mi espacio</Link>;
  if (!context) {
    return <>{back}<PageHeader title="Bóveda de identidad" /><p>Esta sección es solo para la persona dueña</p></>;
  }

  const { supabase, workspaceId, ownerId } = context;
  const query = supabase.from("identity_item").select("id, kind, label, mime_type")
    .eq("workspace_id", workspaceId).eq("owner_membership_id", ownerId)
    .order("created_at", { ascending: false }).order("id");
  const consentQuery = supabase.from("identity_consent").select("purpose, granted, decided_at")
    .eq("workspace_id", workspaceId).eq("owner_membership_id", ownerId);
  const pageSize = 200;
  const [first, consents] = await Promise.all([query.range(0, pageSize - 1), consentQuery]);
  if (first.error || consents.error) throw new Error("No se pudo cargar la bóveda.");
  const items = first.data;
  for (let offset = pageSize; items.length === offset; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw new Error("No se pudo cargar la bóveda.");
    items.push(...data);
  }

  return (
    <div className="legacy-page">
      {back}
      <PageHeader title="Bóveda de identidad" />
      <p>Solo tú ves esto. Ni tu equipo ni los agentes de IA pueden verlo. Sube solo material tuyo.</p>
      <details>
        <summary>Recomendaciones de captura</summary>
        <ul>{captureChecklist.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      </details>
      {sections.map(({ kind, title }) => {
        const matches = items.filter((item) => item.kind === kind);
        return (
          <section key={kind} className="space-y-2 rounded-card border border-border bg-card p-5 shadow-card">
            <h2>{title} ({matches.length})</h2>
            <IdentityUpload kind={kind} workspaceId={workspaceId} ownerId={ownerId} />
            {matches.length > 0 && (
              <ul>{matches.map((item) =>
                <IdentityItem key={item.id} id={item.id} kind={kind} label={item.label} mime={item.mime_type} />,
              )}</ul>
            )}
          </section>
        );
      })}
      <section className="space-y-3 rounded-card border border-border bg-card p-5 shadow-card">
        <h2>Consentimientos</h2>
        <ul>{purposes.map((details) => {
          const decision = consents.data.find((entry) => entry.purpose === details.purpose);
          return <IdentityConsent
            key={details.purpose}
            {...details}
            granted={decision?.granted ?? false}
            date={decision ? dateFormat.format(new Date(decision.decided_at)) : undefined}
          />;
        })}</ul>
      </section>
    </div>
  );
}
