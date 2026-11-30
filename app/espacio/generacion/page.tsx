import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getGenerationContext } from "@/lib/generacion/context";
import { isKeyProvider, type TextProvider } from "@/lib/generacion/input";
import { signGeneratedImages } from "@/lib/generacion/library";
import { GenerationControls, type CredentialRow } from "./controls";

const dateFormat = new Intl.DateTimeFormat("es-EC", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Guayaquil",
});

const providerLabels = {
  openai_compatible: "OpenAI compatible", anthropic: "Anthropic", xai: "xAI", google: "Google", elevenlabs: "ElevenLabs",
};

export default async function GenerationPage() {
  const context = await getGenerationContext();
  if (context.status === "anonymous") redirect("/login?next=/espacio/generacion");

  const back = <Link href="/espacio">← Mi espacio</Link>;
  if (context.status !== "ready") return <>{back}<PageHeader title="Generación" /><p>Espacio no disponible.</p></>;

  const { supabase, workspaceId, canGenerate } = context;
  const outputsRequest = supabase.from("gen_output").select("id, kind, title, body, storage_path, media_asset_id")
    .eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(20);
  const [outputs, credentialRows, usage] = await Promise.all([
    outputsRequest,
    canGenerate ? supabase.from("gen_credential").select("provider, key_last4, base_url")
      .eq("workspace_id", workspaceId)
      .in("provider", ["openai_compatible", "anthropic", "google"]) : null,
    canGenerate ? supabase.from("gen_usage")
      .select("id, created_at, provider, model, kind, input_tokens, output_tokens, units, status")
      .eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(30) : null,
  ]);
  if (outputs.error || credentialRows?.error || usage?.error) throw new Error("No se pudo cargar la generación.");

  const credentials: CredentialRow[] = (credentialRows?.data ?? [])
    .filter((row): row is { provider: TextProvider; key_last4: string; base_url: string } => isKeyProvider(row.provider))
    .map((row) => ({ provider: row.provider, key_last4: row.key_last4, base_url: row.base_url }));

  const images = await signGeneratedImages(context, outputs.data.filter((output) => output.kind === "image"));

  return (
    <div className="legacy-page">
      {back}
      <PageHeader title="Generación" />
      {canGenerate && <GenerationControls owner={context.owner} credentials={credentials} />}
      <section className="space-y-3 rounded-card border border-border bg-card p-5 shadow-card">
        <h2>Salidas recientes</h2>
        {outputs.data.length === 0 ? <p>Aún no hay salidas disponibles.</p> : (
          <ul>{outputs.data.map((output) => {
            const image = output.storage_path ? images.get(output.storage_path) : undefined;
            return (
              <li key={output.id}>
                <details>
                  <summary>{output.title}</summary>
                  {output.kind === "text" && <p className="whitespace-pre-wrap wrap-anywhere">{output.body}</p>}
                  {image && (
                    // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage.
                    <img src={image} alt={output.title} loading="lazy" className="max-w-full rounded-control sm:max-w-lg" />
                  )}
                  {output.kind === "image" && !image && <p>Vista previa no disponible.</p>}
                </details>
              </li>
            );
          })}</ul>
        )}
      </section>
      {usage && (
        <section className="space-y-3 rounded-card border border-border bg-card p-5 shadow-card">
          <h2>Uso reciente</h2>
          {!usage.data.length ? <p>Aún no hay llamadas registradas.</p> : (
            <div className="table-card">
              <table cellPadding={8} className="data-table min-w-2xl">
                <thead><tr><th>Fecha</th><th>Proveedor</th><th>Modelo</th><th>Tipo</th>
                  <th>Tokens de entrada</th><th>Tokens de salida</th><th>Unidades</th><th>Estado</th></tr></thead>
                <tbody>{usage.data.map((call) => (
                  <tr key={call.id}>
                    <td>{dateFormat.format(new Date(call.created_at))}</td><td>{providerLabels[call.provider]}</td>
                    <td>{call.model}</td><td>{call.kind === "text" ? "Texto" : "Imagen"}</td>
                    <td>{call.input_tokens ?? "—"}</td><td>{call.output_tokens ?? "—"}</td><td>{call.units ?? "—"}</td>
                    <td>{call.status === "ok" ? "Correcto" : "Error"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
