import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Table } from "@/components/ui/table";
import { FilterPills } from "@/components/ui/filter-pills";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  companyNames,
  companyOptions,
  contactNames,
  contactOptions,
  crmPermissions,
  currentRole,
  searchCompanies,
  searchContacts,
  searchOpportunities,
  type OpportunityRow,
} from "@/lib/crm/queries";
import { normalizeSearchTerm, parsePage, SEARCH_MAX } from "@/lib/crm/search";
import { formatAmount, NAME_MAX, STAGE_LABEL, STAGES, TEXT_MAX } from "@/lib/crm/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import {
  changeStage,
  createCompany,
  createContact,
  createOpportunity,
  updateCompany,
  updateOpportunity,
} from "./actions";
import { ContactFields, Flash } from "./ui";

const TABS = [
  { key: "contactos", label: "Contactos" },
  { key: "empresas", label: "Empresas" },
  { key: "oportunidades", label: "Oportunidades" },
] as const;
type Tab = (typeof TABS)[number]["key"];

type Params = { tab?: string; q?: string; page?: string; nuevo?: string; editar?: string; ok?: string; error?: string };
type SearchParams = Promise<Params>;

function parseTab(raw: string | undefined): Tab {
  return TABS.some((t) => t.key === raw) ? (raw as Tab) : "contactos";
}

function href(tab: Tab, extra: Record<string, string | number | undefined> = {}): string {
  const p = new URLSearchParams({ tab });
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") p.set(k, String(v));
  return `/espacio/personas?${p.toString()}`;
}

export default function PersonasPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <section>
      <Suspense fallback={<><PageHeader title="Personas" /><p>Cargando…</p></>}>
        <Personas searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

type Db = Awaited<ReturnType<typeof createClient>>;

type Ctx = {
  supabase: Db;
  workspaceId: string;
  q: string;
  page: number;
  perms: ReturnType<typeof crmPermissions>;
  params: Params;
};

async function Personas({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const tab = parseTab(params.tab);
  const q = normalizeSearchTerm(params.q);
  const page = parsePage(params.page);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(href(tab))}`);
  const { data: workspaces } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = workspaces?.[0]?.id;
  if (!workspaceId) return <><PageHeader title="Personas" /><p>Todavía no perteneces a ningún espacio.</p></>;

  const perms = crmPermissions(await currentRole(supabase, workspaceId));
  const ctx: Ctx = { supabase, workspaceId, q, page, perms, params };

  return (
    <>
      <PageHeader title="Personas" actions={createAction(tab, perms, Boolean(params.nuevo))} />
      <FilterPills
        label="Listados de personas"
        className="mb-4"
        items={TABS.map((t) => ({ key: t.key, label: t.label, href: href(t.key), active: t.key === tab }))}
      />

      <Flash ok={params.ok} error={params.error} />

      <form method="get" action="/espacio/personas" className="mb-5 flex flex-wrap items-end gap-2 rounded-card border border-border bg-card p-3">
        <input type="hidden" name="tab" value={tab} />
        <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium sm:max-w-md">
          Buscar{" "}
          <Input name="q" type="search" defaultValue={q} maxLength={SEARCH_MAX} placeholder="Nombre, correo o empresa" />
        </label>{" "}
        <Button type="submit" variant="secondary">Buscar</Button>
        {q && (
          <>
            {" "}
            <Link href={href(tab)}>Limpiar</Link>
          </>
        )}
      </form>

      {tab === "contactos" && <Contactos {...ctx} />}
      {tab === "empresas" && <Empresas {...ctx} />}
      {tab === "oportunidades" && <Oportunidades {...ctx} />}
    </>
  );
}

// Botón de crear de la pestaña, en la cabecera; misma lógica de permisos que los formularios.
function createAction(tab: Tab, perms: ReturnType<typeof crmPermissions>, creating: boolean) {
  if (creating) return undefined;
  if (tab === "contactos" && perms.canWrite) {
    return <Link className="button-link" href={href("contactos", { nuevo: 1 })}>+ Nuevo contacto</Link>;
  }
  if (tab === "empresas" && perms.canCreateCompany) {
    return <Link className="button-link" href={href("empresas", { nuevo: 1 })}>+ Nueva empresa</Link>;
  }
  if (tab === "oportunidades" && perms.canWrite) {
    return <Link className="button-link" href={href("oportunidades", { nuevo: 1 })}>+ Nueva oportunidad</Link>;
  }
  return undefined;
}

function Pager({ tab, q, page, hasMore }: { tab: Tab; q: string; page: number; hasMore: boolean }) {
  if (page === 1 && !hasMore) return null;
  return (
    <p className="mt-4 flex flex-wrap gap-4 text-sm">
      {page > 1 && <Link href={href(tab, { q, page: page - 1 })}>« Anterior</Link>}
      <span>Página {page}</span>
      {hasMore && <Link href={href(tab, { q, page: page + 1 })}>Siguiente »</Link>}
    </p>
  );
}

function ListState({ error, empty, q, none, description, action }: {
  error: boolean; empty: boolean; q: string; none: string; description: string; action?: ReactNode;
}) {
  if (error) {
    return (
      <p role="alert" className="notice-error">
        No se pudo cargar la lista. Inténtalo de nuevo.
      </p>
    );
  }
  return empty ? <Card><EmptyState title={q ? "Sin resultados." : none} description={q ? undefined : description} action={!q && action} /></Card> : null;
}

// Contactos -------------------------------------------------------------------

async function Contactos({ supabase, workspaceId, q, page, perms, params }: Ctx) {
  const result = await searchContacts(supabase, workspaceId, q, page);
  const showForm = perms.canWrite && Boolean(params.nuevo);
  const [names, companies] = await Promise.all([
    companyNames(
      supabase,
      result.rows.map((r) => r.company_id),
    ),
    showForm ? companyOptions(supabase, workspaceId) : Promise.resolve([]),
  ]);

  return (
    <>
      {perms.canWrite &&
        (showForm ? (
          <form action={createContact} className="form-card">
            <h2>Nuevo contacto</h2>
            <ContactFields companies={companies} />
            <Button type="submit">Crear contacto</Button> <Link href={href("contactos")} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
          </form>
        ) : (
          perms.canCreateCompany && (result.rows.length > 0 || Boolean(q)) && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Link
                className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted"
                href="/espacio/personas/importar"
              >
                Importar CSV
              </Link>
            </div>
          )
        ))}

      <ListState error={result.error} empty={result.rows.length === 0} q={q} none="Aún no hay contactos."
        description="Las personas con las que trabajas: clientes, aliados, contactos."
        action={perms.canWrite && !showForm && (
          <div className="flex flex-wrap justify-center gap-2">
            <Link className="button-link" href={href("contactos", { nuevo: "1" })}>Crear mi primer contacto</Link>
            {perms.canCreateCompany && <Link className="button-link" href="/espacio/personas/importar">Importar contactos</Link>}
          </div>
        )} />
      {result.rows.length > 0 && (
        <Table className="min-w-xl">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Teléfono</th>
              <th>Empresa</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link href={`/espacio/personas/${c.id}`}>{c.full_name}</Link>
                </td>
                <td>{c.email ?? "—"}</td>
                <td>{c.phone ?? "—"}</td>
                <td>{(c.company_id && names.get(c.company_id)) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pager tab="contactos" q={q} page={page} hasMore={result.hasMore} />
    </>
  );
}

// Empresas --------------------------------------------------------------------

async function Empresas({ supabase, workspaceId, q, page, perms, params }: Ctx) {
  const result = await searchCompanies(supabase, workspaceId, q, page);
  const editId = perms.canWrite ? parseUuid(params.editar) : null;
  const { data: editing } = editId
    ? await supabase.from("company").select("id, name, website, notes").eq("id", editId).maybeSingle()
    : { data: null };

  return (
    <>
      {perms.canCreateCompany && params.nuevo && (
        <form action={createCompany} className="form-card">
          <h2>Nueva empresa</h2>
          <CompanyFields />
          <Button type="submit">Crear empresa</Button> <Link href={href("empresas")} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
        </form>
      )}

      {editing && (
        <form action={updateCompany} className="form-card">
          <h2>Editar empresa</h2>
          <input type="hidden" name="id" value={editing.id} />
          <CompanyFields values={editing} />
          <Button type="submit">Guardar</Button> <Link href={href("empresas", { q })} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
        </form>
      )}

      <ListState error={result.error} empty={result.rows.length === 0} q={q} none="Aún no hay empresas."
        description="Organiza las empresas con las que trabajas y sus contactos."
        action={perms.canCreateCompany && !params.nuevo && <Link className="button-link" href={href("empresas", { nuevo: "1" })}>Crear mi primera empresa</Link>} />
      {result.rows.length > 0 && (
        <ul className="divide-y divide-border rounded-card border border-border bg-card shadow-card">
          {result.rows.map((c) => (
            <li key={c.id} className="px-4 py-3 text-sm">
              <strong>{c.name}</strong>
              {c.website && <span> · {c.website}</span>}
              {perms.canWrite && (
                <>
                  {" "}
                  · <Link href={href("empresas", { q, page, editar: c.id })} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Editar</Link>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager tab="empresas" q={q} page={page} hasMore={result.hasMore} />
    </>
  );
}

function CompanyFields({ values }: { values?: { name: string; website: string | null; notes: string | null } }) {
  return (
    <>
      <label className="field-stack">
        Nombre
        <Input name="name" required maxLength={NAME_MAX} defaultValue={values?.name} />
      </label>
      <label className="field-stack">
        Web
        <Input name="website" maxLength={200} defaultValue={values?.website ?? ""} />
      </label>
      <label className="field-stack">
        Notas
        <Textarea name="notes" maxLength={TEXT_MAX} rows={3} defaultValue={values?.notes ?? ""} />
      </label>
    </>
  );
}

// Oportunidades ---------------------------------------------------------------

async function editingOpportunity(supabase: Db, id: string | null): Promise<OpportunityRow | null> {
  if (!id) return null;
  const { data } = await supabase
    .from("opportunity")
    .select("id, title, stage, amount, currency, lost_reason, contact_id, company_id")
    .eq("id", id)
    .maybeSingle();
  return data;
}

async function Oportunidades({ supabase, workspaceId, q, page, perms, params }: Ctx) {
  const result = await searchOpportunities(supabase, workspaceId, q, page);
  const editId = perms.canWrite ? parseUuid(params.editar) : null;
  const showForm = perms.canWrite && (Boolean(params.nuevo) || Boolean(editId));
  const [cNames, pNames, companies, contacts, editing] = await Promise.all([
    companyNames(
      supabase,
      result.rows.map((r) => r.company_id),
    ),
    contactNames(
      supabase,
      result.rows.map((r) => r.contact_id),
    ),
    showForm ? companyOptions(supabase, workspaceId) : Promise.resolve([]),
    showForm ? contactOptions(supabase, workspaceId) : Promise.resolve([]),
    editingOpportunity(supabase, editId),
  ]);

  return (
    <>
      {perms.canWrite && params.nuevo && (
        <form action={createOpportunity} className="form-card">
          <h2>Nueva oportunidad</h2>
          <OpportunityFields companies={companies} contacts={contacts} />
          <Button type="submit">Crear oportunidad</Button> <Link href={href("oportunidades")} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
        </form>
      )}

      {editing && (
        <form action={updateOpportunity} className="form-card">
          <h2>Editar oportunidad</h2>
          <input type="hidden" name="id" value={editing.id} />
          <OpportunityFields companies={companies} contacts={contacts} values={editing} />
          <Button type="submit">Guardar</Button> <Link href={href("oportunidades", { q })} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link>
        </form>
      )}

      <ListState error={result.error} empty={result.rows.length === 0} q={q} none="Aún no hay oportunidades."
        description="Sigue las oportunidades de trabajo desde el primer contacto hasta el cierre."
        action={perms.canWrite && !showForm && <Link className="button-link" href={href("oportunidades", { nuevo: "1" })}>Crear mi primera oportunidad</Link>} />
      {result.rows.length > 0 && (
        <div
          className="task-scroll"
        >
          {STAGES.map((stage) => {
            const items = result.rows.filter((o) => o.stage === stage);
            return (
              <div key={stage} className="grid content-start gap-2 rounded-card bg-muted p-3">
                <h2 className="text-sm">
                  {STAGE_LABEL[stage]} ({items.length})
                </h2>
                {items.map((o) => (
                  <Card key={o.id} className="space-y-1 p-3 text-sm">
                    <strong>{o.title}</strong>
                    {/* Importe con su moneda, uno a uno: nunca se suman monedas distintas. */}
                    <div>{formatAmount(o.amount, o.currency)}</div>
                    {o.contact_id && pNames.get(o.contact_id) && (
                      <div>
                        <Link href={`/espacio/personas/${o.contact_id}`}>{pNames.get(o.contact_id)}</Link>
                      </div>
                    )}
                    {o.company_id && cNames.get(o.company_id) && <div>{cNames.get(o.company_id)}</div>}
                    {o.stage === "perdida" && o.lost_reason && <div>Motivo: {o.lost_reason}</div>}
                    {perms.canWrite && (
                      <>
                        <StageForm id={o.id} stage={o.stage} />
                        <Link href={href("oportunidades", { q, page, editar: o.id })} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Editar</Link>{" "}
                        <Link href={`/espacio/tareas?nuevo=1&oportunidad=${o.id}`} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Nuevo seguimiento</Link>
                      </>
                    )}
                  </Card>
                ))}
              </div>
            );
          })}
        </div>
      )}
      <Pager tab="oportunidades" q={q} page={page} hasMore={result.hasMore} />
    </>
  );
}

// Selector de etapa. El motivo solo cuenta al pasar a Perdida (lo exige el servidor).
function StageForm({ id, stage }: { id: string; stage: OpportunityRow["stage"] }) {
  return (
    <form action={changeStage} className="my-2 grid gap-1.5">
      <input type="hidden" name="id" value={id} />
      <label>
        Etapa{" "}
        <Select name="stage" defaultValue={stage}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </Select>
      </label>
      <Input name="lost_reason" maxLength={TEXT_MAX} placeholder="Motivo (si es Perdida)" aria-label="Motivo" />
      <Button type="submit" variant="secondary" size="sm">Cambiar etapa</Button>
    </form>
  );
}

function OpportunityFields({
  companies,
  contacts,
  values,
}: {
  companies: { id: string; name: string }[];
  contacts: { id: string; full_name: string }[];
  values?: OpportunityRow;
}) {
  return (
    <>
      <label className="field-stack">
        Título
        <Input name="title" required maxLength={NAME_MAX} defaultValue={values?.title} />
      </label>
      <label className="field-stack">
        Contacto
        <Select name="contact_id" defaultValue={values?.contact_id ?? ""}>
          <option value="">Sin contacto</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_name}
            </option>
          ))}
        </Select>
      </label>
      <label className="field-stack">
        Empresa
        <Select name="company_id" defaultValue={values?.company_id ?? ""}>
          <option value="">Sin empresa</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </label>
      <label className="field-stack">
        Etapa
        <Select name="stage" defaultValue={values?.stage ?? "contacto"}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </Select>
      </label>
      <label className="field-stack">
        Motivo (obligatorio si es Perdida)
        <Input name="lost_reason" maxLength={TEXT_MAX} defaultValue={values?.lost_reason ?? ""} />
      </label>
      <label className="field-stack">
        Importe
        <Input name="amount" inputMode="decimal" defaultValue={values?.amount ?? ""} />
      </label>
      <label className="field-stack">
        Moneda (3 letras)
        <Input name="currency" maxLength={3} placeholder="USD" defaultValue={values?.currency ?? ""} />
      </label>
    </>
  );
}
