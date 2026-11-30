import { InteractionPrompt } from "@/components/byoai/interaction-prompt";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { workspacePromptContext } from "@/lib/byoai/workspace-context";
import { companyOptions, crmPermissions, currentRole, type OpportunityRow } from "@/lib/crm/queries";
import { EVIDENCE_LABEL, EVIDENCE_TYPES } from "@/lib/crm/interaction";
import { formatAmount, NAME_MAX, STAGE_LABEL, STAGES, TEXT_MAX } from "@/lib/crm/validation";
import { DEFAULT_TIMEZONE, parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { TASK_COLUMNS, type TaskRow } from "@/lib/tasks/queries";
import { TASK_STATUS_LABEL } from "@/lib/tasks/validation";
import { DoneButton, TaskMeta } from "../../tareas/ui";
import { logInteraction, updateContact } from "../actions";
import { ContactFields, Flash, WriteEmail } from "../ui";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string; editar?: string; registrar?: string; from?: string }>;
};

export default function ContactoPage(props: Props) {
  return (
    <section>
      <p>
        <Link href="/espacio/personas">← Personas</Link>
      </p>
      <Suspense fallback={<p>Cargando…</p>}>
        <Contacto {...props} />
      </Suspense>
    </section>
  );
}

// Fecha y hora en la zona del perfil; si la zona no es válida, la de por defecto.
function formatWhen(iso: string, timeZone: string): string {
  const opts = { dateStyle: "medium", timeStyle: "short" } as const;
  try {
    return new Intl.DateTimeFormat("es-EC", { ...opts, timeZone }).format(new Date(iso));
  } catch {
    return new Intl.DateTimeFormat("es-EC", { ...opts, timeZone: DEFAULT_TIMEZONE }).format(new Date(iso));
  }
}

async function contactCompany(supabase: Awaited<ReturnType<typeof createClient>>, companyId: string | null) {
  if (!companyId) return null;
  const { data } = await supabase.from("company").select("id, name, website").eq("id", companyId).maybeSingle();
  return data;
}

type ContactOpportunity = Pick<OpportunityRow, "id" | "title" | "stage" | "amount" | "currency" | "lost_reason">;

async function contactOpportunities(
  supabase: Awaited<ReturnType<typeof createClient>>,
  contactId: string,
): Promise<{ data: ContactOpportunity[]; error: boolean }> {
  const { data, error } = await supabase
    .from("opportunity")
    .select("id, title, stage, amount, currency, lost_reason")
    .eq("contact_id", contactId)
    .order("updated_at", { ascending: false });
  return { data: data ?? [], error: Boolean(error) };
}

async function Contacto({ params, searchParams }: Props) {
  const [{ id: rawId }, sp] = await Promise.all([params, searchParams]);
  const id = parseUuid(rawId);
  if (!id) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/espacio/personas/${id}`)}`);

  // RLS: si el usuario no puede ver el contacto, no hay fila y se responde 404.
  const { data: contact } = await supabase
    .from("contact")
    .select("id, workspace_id, full_name, email, phone, source, notes, company_id")
    .eq("id", id)
    .maybeSingle();
  if (!contact) notFound();

  const [{ data: profile }, role, company, oppsRes, interactionsRes, tasksRes] = await Promise.all([
    supabase.from("profile").select("timezone").eq("user_id", user.id).maybeSingle(),
    currentRole(supabase, contact.workspace_id),
    contactCompany(supabase, contact.company_id),
    contactOpportunities(supabase, id),
    supabase
      .from("interaction")
      .select("id, occurred_at, channel, summary, outcome")
      .eq("contact_id", id)
      .order("occurred_at", { ascending: false })
      .limit(100),
    supabase
      .from("task")
      .select(TASK_COLUMNS)
      .eq("contact_id", id)
      .order("due_on", { ascending: true, nullsFirst: false })
      .limit(100),
  ]);
  const tasks: TaskRow[] = tasksRes.data ?? [];
  const followUp = (params: Record<string, string>) =>
    `/espacio/tareas?${new URLSearchParams({ nuevo: "1", ...params }).toString()}`;
  const perms = crmPermissions(role);
  const editing = perms.canWrite && sp.editar === "1";
  const companies = editing ? await companyOptions(supabase, contact.workspace_id) : [];
  const opportunities = oppsRes.data;
  const interactions = interactionsRes.data ?? [];
  const tz = profile?.timezone ?? DEFAULT_TIMEZONE;
  const registering = perms.canWrite && sp.registrar === "1";
  const { data: workspace } = registering
    ? await supabase.from("workspace").select("id, name").eq("id", contact.workspace_id).maybeSingle()
    : { data: null };
  const promptContext = workspace ? await workspacePromptContext(supabase, workspace) : "";
  // Seguimientos abiertos, el más próximo primero (ya vienen por fecha).
  const openTasks = tasks.filter((t) => t.status !== "hecho");

  return (
    <div className="legacy-page">
      <h1>{contact.full_name}</h1>
      <Flash ok={sp.ok} error={sp.error} />

      {editing ? (
        <form action={updateContact} className="form-card">
          <h2>Editar contacto</h2>
          <input type="hidden" name="id" value={contact.id} />
          <ContactFields companies={companies} values={contact} />
          <Button type="submit">Guardar</Button> <Link href={`/espacio/personas/${contact.id}`}>Cancelar</Link>
        </form>
      ) : (
        <div className="form-card">
          <p>Correo: {contact.email ?? "—"}</p>
          <p>Teléfono: {contact.phone ?? "—"}</p>
          <p>Fuente: {contact.source ?? "—"}</p>
          <p>
            Empresa: {company ? company.name : "—"}
            {company?.website && <> · {company.website}</>}
          </p>
          {contact.notes && <p className="whitespace-pre-wrap">{contact.notes}</p>}
          {perms.canWrite && <Link href={`/espacio/personas/${contact.id}?editar=1`}>Editar</Link>}
        </div>
      )}

      <h2>Oportunidades</h2>
      {oppsRes.error && <p role="alert">No se pudieron cargar las oportunidades.</p>}
      {opportunities.length === 0 ? (
        <p>Sin oportunidades.</p>
      ) : (
        <ul>
          {opportunities.map((o) => (
            <li key={o.id}>
              <strong>{o.title}</strong> · {STAGE_LABEL[o.stage]} · {formatAmount(o.amount, o.currency)}
              {o.stage === "perdida" && o.lost_reason && <> · Motivo: {o.lost_reason}</>}
              {perms.canWrite && (
                <>
                  {" "}
                  · <Link href={followUp({ contacto: contact.id, oportunidad: o.id })}>Nuevo seguimiento</Link>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <h2>Seguimientos</h2>
      {perms.canWrite && (
        <p>
          <Link href={followUp({ contacto: contact.id })}>+ Nuevo seguimiento</Link>
        </p>
      )}
      {tasksRes.error && <p role="alert">No se pudieron cargar los seguimientos.</p>}
      {tasks.length === 0 ? (
        <p>Sin seguimientos.</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card shadow-card">
          {tasks.map((t) => (
            <li key={t.id} className="px-4 py-3">
              {perms.canWrite && t.status !== "hecho" && <DoneButton id={t.id} back={`/espacio/personas/${contact.id}`} />}{" "}
              <strong>{t.title}</strong> · {TASK_STATUS_LABEL[t.status]}
              <TaskMeta task={{ ...t, contact_id: null, opportunity_id: null }} />
              {t.id === openTasks[0]?.id && <WriteEmail email={contact.email} nextStep={t.title} />}
            </li>
          ))}
        </ul>
      )}

      <h2 id="conversaciones">Conversaciones</h2>
      {perms.canWrite &&
        (registering ? (
          <form action={logInteraction} className="form-card">
            <h3>Registrar conversación</h3>
            <InteractionPrompt context={promptContext} />
            <input type="hidden" name="contact_id" value={contact.id} />
            {sp.from === "hoy" && <input type="hidden" name="from" value="hoy" />}
            <label className="field-stack">
              De qué hablaron
              <textarea name="summary" required maxLength={TEXT_MAX} rows={3} />
            </label>
            <label className="field-stack">
              Resultado
              <input name="outcome" maxLength={TEXT_MAX} placeholder="Si marcas Perdida, es el motivo" />
            </label>
            <label className="field-stack">
              Tipo de evidencia
              <select name="evidence_type" defaultValue="observed">
                {EVIDENCE_TYPES.map((e) => (
                  <option key={e} value={e}>
                    {EVIDENCE_LABEL[e]}
                  </option>
                ))}
              </select>
            </label>
            {opportunities.length > 0 && (
              <>
                <label className="field-stack">
                  Oportunidad
                  <select name="opportunity_id" defaultValue="">
                    <option value="">Ninguna</option>
                    {opportunities.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title} ({STAGE_LABEL[o.stage]})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-stack">
                  Nueva etapa
                  <select name="stage" defaultValue="">
                    <option value="">Sin cambio</option>
                    {STAGES.map((s) => (
                      <option key={s} value={s}>
                        {STAGE_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {openTasks.length > 0 && (
              <label className="field-stack">
                Cerrar seguimiento
                <select name="complete_task_id" defaultValue={openTasks[0].id}>
                  <option value="">No cerrar ninguno</option>
                  {openTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                      {t.due_on ? ` (${t.due_on})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field-stack">
              Siguiente paso
              <input name="next_title" maxLength={NAME_MAX} placeholder="Ej.: Enviar la propuesta" />
            </label>
            <label className="field-stack">
              Fecha del siguiente paso
              <input name="next_due" type="date" />
            </label>
            <Button type="submit">Registrar</Button>{" "}
            <Link href={sp.from === "hoy" ? "/espacio" : `/espacio/personas/${contact.id}`}>Cancelar</Link>
          </form>
        ) : (
          <p>
            <Link href={`/espacio/personas/${contact.id}?registrar=1#conversaciones`}>+ Registrar conversación</Link>
          </p>
        ))}
      {interactionsRes.error && <p role="alert">No se pudieron cargar las conversaciones.</p>}
      {interactions.length === 0 ? (
        <p>Sin conversaciones registradas.</p>
      ) : (
        <ol className="divide-y divide-border rounded-card border border-border bg-card shadow-card">
          {interactions.map((i) => (
            <li key={i.id} className="px-4 py-3">
              <div>
                <time dateTime={i.occurred_at}>{formatWhen(i.occurred_at, tz)}</time>
                {i.channel && <> · {i.channel}</>}
              </div>
              <div className="whitespace-pre-wrap">{i.summary}</div>
              {i.outcome && <div>Resultado: {i.outcome}</div>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
