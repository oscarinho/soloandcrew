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
import { box, ContactFields, field, Flash } from "./ui";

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
      <h1>Personas</h1>
      <Suspense fallback={<p>Cargando…</p>}>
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
  if (!workspaceId) return <p>Todavía no perteneces a ningún espacio.</p>;

  const perms = crmPermissions(await currentRole(supabase, workspaceId));
  const ctx: Ctx = { supabase, workspaceId, q, page, perms, params };

  return (
    <>
      <nav aria-label="Pestañas" style={{ display: "flex", gap: "1rem", marginBottom: "1rem" }}>
        {TABS.map((t) =>
          t.key === tab ? (
            <strong key={t.key} aria-current="page">
              {t.label}
            </strong>
          ) : (
            <Link key={t.key} href={href(t.key)}>
              {t.label}
            </Link>
          ),
        )}
      </nav>

      <Flash ok={params.ok} error={params.error} />

      <form method="get" action="/espacio/personas" style={{ marginBottom: "1rem" }}>
        <input type="hidden" name="tab" value={tab} />
        <label>
          Buscar{" "}
          <input name="q" type="search" defaultValue={q} maxLength={SEARCH_MAX} placeholder="Nombre, correo o empresa" />
        </label>{" "}
        <button type="submit">Buscar</button>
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

function Pager({ tab, q, page, hasMore }: { tab: Tab; q: string; page: number; hasMore: boolean }) {
  if (page === 1 && !hasMore) return null;
  return (
    <p style={{ display: "flex", gap: "1rem" }}>
      {page > 1 && <Link href={href(tab, { q, page: page - 1 })}>« Anterior</Link>}
      <span>Página {page}</span>
      {hasMore && <Link href={href(tab, { q, page: page + 1 })}>Siguiente »</Link>}
    </p>
  );
}

function ListState({ error, empty, q, none }: { error: boolean; empty: boolean; q: string; none: string }) {
  if (error) {
    return (
      <p role="alert" style={{ color: "#b00" }}>
        No se pudo cargar la lista. Inténtalo de nuevo.
      </p>
    );
  }
  return empty ? <p>{q ? "Sin resultados." : none}</p> : null;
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
          <form action={createContact} style={box}>
            <h2>Nuevo contacto</h2>
            <ContactFields companies={companies} />
            <button type="submit">Crear contacto</button> <Link href={href("contactos")}>Cancelar</Link>
          </form>
        ) : (
          <p style={{ display: "flex", gap: "1rem" }}>
            <Link href={href("contactos", { nuevo: 1 })}>+ Nuevo contacto</Link>
            {perms.canCreateCompany && <Link href="/espacio/personas/importar">Importar CSV</Link>}
          </p>
        ))}

      <ListState error={result.error} empty={result.rows.length === 0} q={q} none="Aún no hay contactos." />
      {result.rows.length > 0 && (
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Teléfono</th>
              <th>Empresa</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((c) => (
              <tr key={c.id} style={{ borderTop: "1px solid #eee" }}>
                <td>
                  <Link href={`/espacio/personas/${c.id}`}>{c.full_name}</Link>
                </td>
                <td>{c.email ?? "—"}</td>
                <td>{c.phone ?? "—"}</td>
                <td>{(c.company_id && names.get(c.company_id)) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
      {perms.canCreateCompany &&
        (params.nuevo ? (
          <form action={createCompany} style={box}>
            <h2>Nueva empresa</h2>
            <CompanyFields />
            <button type="submit">Crear empresa</button> <Link href={href("empresas")}>Cancelar</Link>
          </form>
        ) : (
          <p>
            <Link href={href("empresas", { nuevo: 1 })}>+ Nueva empresa</Link>
          </p>
        ))}

      {editing && (
        <form action={updateCompany} style={box}>
          <h2>Editar empresa</h2>
          <input type="hidden" name="id" value={editing.id} />
          <CompanyFields values={editing} />
          <button type="submit">Guardar</button> <Link href={href("empresas", { q })}>Cancelar</Link>
        </form>
      )}

      <ListState error={result.error} empty={result.rows.length === 0} q={q} none="Aún no hay empresas." />
      {result.rows.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0 }}>
          {result.rows.map((c) => (
            <li key={c.id} style={{ borderTop: "1px solid #eee", padding: "0.5rem 0" }}>
              <strong>{c.name}</strong>
              {c.website && <span> · {c.website}</span>}
              {perms.canWrite && (
                <>
                  {" "}
                  · <Link href={href("empresas", { q, page, editar: c.id })}>Editar</Link>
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
      <label style={field}>
        Nombre
        <input name="name" required maxLength={NAME_MAX} defaultValue={values?.name} />
      </label>
      <label style={field}>
        Web
        <input name="website" maxLength={200} defaultValue={values?.website ?? ""} />
      </label>
      <label style={field}>
        Notas
        <textarea name="notes" maxLength={TEXT_MAX} rows={3} defaultValue={values?.notes ?? ""} />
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
      {perms.canWrite &&
        (params.nuevo ? (
          <form action={createOpportunity} style={box}>
            <h2>Nueva oportunidad</h2>
            <OpportunityFields companies={companies} contacts={contacts} />
            <button type="submit">Crear oportunidad</button> <Link href={href("oportunidades")}>Cancelar</Link>
          </form>
        ) : (
          <p>
            <Link href={href("oportunidades", { nuevo: 1 })}>+ Nueva oportunidad</Link>
          </p>
        ))}

      {editing && (
        <form action={updateOpportunity} style={box}>
          <h2>Editar oportunidad</h2>
          <input type="hidden" name="id" value={editing.id} />
          <OpportunityFields companies={companies} contacts={contacts} values={editing} />
          <button type="submit">Guardar</button> <Link href={href("oportunidades", { q })}>Cancelar</Link>
        </form>
      )}

      <ListState error={result.error} empty={result.rows.length === 0} q={q} none="Aún no hay oportunidades." />
      {result.rows.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${STAGES.length}, minmax(180px, 1fr))`,
            gap: "0.75rem",
            overflowX: "auto",
          }}
        >
          {STAGES.map((stage) => {
            const items = result.rows.filter((o) => o.stage === stage);
            return (
              <div key={stage} style={{ background: "#f7f7f7", borderRadius: 8, padding: "0.5rem" }}>
                <h2 style={{ fontSize: "1rem" }}>
                  {STAGE_LABEL[stage]} ({items.length})
                </h2>
                {items.map((o) => (
                  <article key={o.id} style={{ ...box, background: "#fff", padding: "0.5rem", marginBottom: "0.5rem" }}>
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
                        <Link href={href("oportunidades", { q, page, editar: o.id })}>Editar</Link> ·{" "}
                        <Link href={`/espacio/tareas?nuevo=1&oportunidad=${o.id}`}>Nuevo seguimiento</Link>
                      </>
                    )}
                  </article>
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
    <form action={changeStage} style={{ display: "grid", gap: "0.25rem", margin: "0.5rem 0" }}>
      <input type="hidden" name="id" value={id} />
      <label>
        Etapa{" "}
        <select name="stage" defaultValue={stage}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <input name="lost_reason" maxLength={TEXT_MAX} placeholder="Motivo (si es Perdida)" aria-label="Motivo" />
      <button type="submit">Cambiar etapa</button>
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
      <label style={field}>
        Título
        <input name="title" required maxLength={NAME_MAX} defaultValue={values?.title} />
      </label>
      <label style={field}>
        Contacto
        <select name="contact_id" defaultValue={values?.contact_id ?? ""}>
          <option value="">Sin contacto</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_name}
            </option>
          ))}
        </select>
      </label>
      <label style={field}>
        Empresa
        <select name="company_id" defaultValue={values?.company_id ?? ""}>
          <option value="">Sin empresa</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label style={field}>
        Etapa
        <select name="stage" defaultValue={values?.stage ?? "contacto"}>
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label style={field}>
        Motivo (obligatorio si es Perdida)
        <input name="lost_reason" maxLength={TEXT_MAX} defaultValue={values?.lost_reason ?? ""} />
      </label>
      <label style={field}>
        Importe
        <input name="amount" inputMode="decimal" defaultValue={values?.amount ?? ""} />
      </label>
      <label style={field}>
        Moneda (3 letras)
        <input name="currency" maxLength={3} placeholder="USD" defaultValue={values?.currency ?? ""} />
      </label>
    </>
  );
}
