import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { companyNames, companyOptions, crmPermissions, currentRole } from "@/lib/crm/queries";
import { ilikeOrFilter, normalizeSearchTerm, SEARCH_MAX } from "@/lib/crm/search";
import { TAG_MAX, TEMPLATE_KEYS, TEMPLATES, TITLE_MAX, normalizeTag, parseTemplate } from "@/lib/pages/validation";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { archivePage, createPage, unarchivePage, updatePage } from "./actions";
import { MarkdownEditor, MarkdownView } from "./ui";

type Props = {
  searchParams: Promise<{
    q?: string;
    etiqueta?: string;
    archivadas?: string;
    nuevo?: string;
    plantilla?: string;
    editar?: string;
    ok?: string;
    error?: string;
  }>;
};

// La lista no trae el cuerpo (hasta 100 000 caracteres); el detalle sí.
const LIST_COLUMNS = "id, title, tags, company_id, archived_at, updated_at";
const DETAIL_COLUMNS = "id, title, tags, company_id, archived_at, updated_at, body_md";
const LIMIT = 200;

type PageRow = {
  id: string;
  title: string;
  tags: string[];
  company_id: string | null;
  archived_at: string | null;
  updated_at: string;
};
type PageDetail = PageRow & { body_md: string };
type ListState = { q: string; tag: string; archived: boolean };

const OK: Record<string, string> = {
  guardada: "Página guardada.",
  archivada: "Página archivada.",
  restaurada: "Página restaurada.",
};

export default function PaginasPage(props: Props) {
  return (
    <section>
      <PageHeader title="Páginas" />
      <Suspense fallback={<p role="status">Cargando…</p>}>
        <Paginas {...props} />
      </Suspense>
    </section>
  );
}

// Enlace a la lista conservando búsqueda, etiqueta y archivadas.
function listHref(state: ListState, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.tag) params.set("etiqueta", state.tag);
  if (state.archived) params.set("archivadas", "1");
  for (const [k, v] of Object.entries(extra)) params.set(k, v);
  const s = params.toString();
  return s ? `/espacio/paginas?${s}` : "/espacio/paginas";
}

function tagsLabel(tags: string[]): string {
  return tags.map((t) => `#${t}`).join(" ");
}

async function Paginas({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/paginas");
  const { data: ws } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = ws?.[0]?.id;
  if (!workspaceId) redirect("/espacio");

  const role = await currentRole(supabase, workspaceId);
  const { canWrite } = crmPermissions(role);

  const state: ListState = {
    q: normalizeSearchTerm(sp.q),
    tag: Array.from(normalizeTag(sp.etiqueta)).slice(0, TAG_MAX).join(""),
    archived: sp.archivadas === "1",
  };

  let query = supabase.from("page").select(LIST_COLUMNS).eq("workspace_id", workspaceId);
  query = state.archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  // Búsqueda «contiene» en título y cuerpo, con comodines y comillas escapados.
  const filter = ilikeOrFilter(["title", "body_md"], state.q);
  if (filter) query = query.or(filter);
  if (state.tag) query = query.contains("tags", [state.tag]);
  const { data, error } = await query.order("updated_at", { ascending: false }).limit(LIMIT);
  const pages: PageRow[] = data ?? [];

  const editId = parseUuid(sp.editar);
  let editing: PageDetail | null = null;
  if (editId) {
    const { data: one } = await supabase.from("page").select(DETAIL_COLUMNS).eq("id", editId).maybeSingle();
    editing = one ?? null;
  }

  const creating = canWrite && sp.nuevo === "1";
  const template = parseTemplate(sp.plantilla);
  const [companies, names] = await Promise.all([
    creating ? companyOptions(supabase, workspaceId) : Promise.resolve([]),
    companyNames(supabase, [...pages.map((p) => p.company_id), editing?.company_id ?? null]),
  ]);
  // Etiquetas de las páginas listadas, para filtrar con un clic.
  const allTags = [...new Set(pages.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b, "es"));
  const closeHref = listHref(state);

  return (
    <>
      {sp.ok && OK[sp.ok] && <p role="status">{OK[sp.ok]}</p>}
      {sp.error && (
        <p role="alert" className="notice-error">
          {sp.error}
        </p>
      )}
      {error && <ErrorState message="No se pudieron cargar las páginas." />}

      <form
        method="get"
        action="/espacio/paginas"
        className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-border bg-card p-3"
      >
        <Input
          className="w-full sm:max-w-sm"
          name="q"
          type="search"
          defaultValue={state.q}
          maxLength={SEARCH_MAX}
          placeholder="Buscar en título y texto"
          aria-label="Buscar páginas"
        />
        {state.tag && <input type="hidden" name="etiqueta" value={state.tag} />}
        {state.archived && <input type="hidden" name="archivadas" value="1" />}
        <Button type="submit" variant="secondary">Buscar</Button>
        {(state.q || state.tag) && <Link href={listHref({ ...state, q: "", tag: "" })}>Limpiar</Link>}
      </form>

      <nav aria-label="Acciones" className="filter-strip mb-4">
        {canWrite && !creating && (
          <>
            <span>Nueva página:</span>
            <Link href="/espacio/paginas?nuevo=1">En blanco</Link>
            {TEMPLATE_KEYS.map((k) => (
              <Link key={k} href={`/espacio/paginas?nuevo=1&plantilla=${k}`}>
                {TEMPLATES[k].label}
              </Link>
            ))}
          </>
        )}
        <Link href={listHref({ ...state, archived: !state.archived })}>
          {state.archived ? "Ver activas" : "Ver archivadas"}
        </Link>
      </nav>

      {allTags.length > 0 && (
        <nav aria-label="Etiquetas" className="filter-strip mb-4">
          <span>Etiquetas:</span>
          {allTags.map((t) =>
            t === state.tag ? (
              <strong key={t} aria-current="true">#{t}</strong>
            ) : (
              <Link key={t} href={listHref({ ...state, tag: t })}>
                #{t}
              </Link>
            ),
          )}
          {state.tag && <Link href={listHref({ ...state, tag: "" })}>Quitar etiqueta</Link>}
        </nav>
      )}

      {creating && (
        <Card className="my-4 max-w-3xl">
          <h2>
            Nueva página{template && ` · ${TEMPLATES[template].label}`}
          </h2>
          <form action={createPage}>
            {template && <input type="hidden" name="plantilla" value={template} />}
            <PageFields />
            {companies.length > 0 && (
              <label className="field-stack">
                Empresa (opcional)
                <Select name="company_id" defaultValue="">
                  {/* El contractor solo crea con una empresa de su alcance. */}
                  {role !== "contractor" && <option value="">Sin empresa</option>}
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <MarkdownEditor key={template ?? "blanco"} body={template ? TEMPLATES[template].body : ""} ai />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit">Guardar</Button> <Link href={closeHref}>Cancelar</Link>
            </div>
          </form>
        </Card>
      )}

      {editing && (
        <Card className="my-4 max-w-3xl">
          <h2>{editing.title}</h2>
          <p>
            <small>
              Actualizada el {editing.updated_at.slice(0, 10)}
              {editing.company_id && names.get(editing.company_id) && <> · {names.get(editing.company_id)}</>}
              {editing.archived_at && <> · Archivada</>}
              {editing.tags.length > 0 && <> · {tagsLabel(editing.tags)}</>}
            </small>
          </p>
          {canWrite ? (
            <>
              <form action={updatePage}>
                <input type="hidden" name="id" value={editing.id} />
                <PageFields page={editing} />
                <MarkdownEditor key={editing.id} body={editing.body_md} />
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit">Guardar cambios</Button> <Link href={closeHref}>Cerrar</Link>
                </div>
              </form>
              <form action={editing.archived_at ? unarchivePage : archivePage} className="mt-4">
                <input type="hidden" name="id" value={editing.id} />
                <Button type="submit" variant="secondary">{editing.archived_at ? "Restaurar" : "Archivar"}</Button>
              </form>
            </>
          ) : (
            <>
              <MarkdownView source={editing.body_md} />
              <p>
                <Link href={closeHref}>Cerrar</Link>
              </p>
            </>
          )}
        </Card>
      )}

      {pages.length === 0 ? (
        <Card>
          <EmptyState
            title={state.q || state.tag
              ? "No hay páginas que coincidan."
              : state.archived
                ? "No hay páginas archivadas."
                : "Aún no hay páginas."}
          />
        </Card>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card shadow-card">
          {pages.map((p) => (
            <li key={p.id} className="px-4 py-3">
              <Link href={listHref(state, { editar: p.id })}>
                <strong>{p.title}</strong>
              </Link>{" "}
              <small>
                {p.updated_at.slice(0, 10)}
                {p.company_id && names.get(p.company_id) && <> · {names.get(p.company_id)}</>}
                {p.tags.length > 0 && <> · {tagsLabel(p.tags)}</>}
              </small>
            </li>
          ))}
        </ul>
      )}
      {pages.length >= LIMIT && <p role="status">Se muestran las {LIMIT} páginas más recientes.</p>}
    </>
  );
}

function PageFields({ page }: { page?: PageDetail }) {
  return (
    <>
      <label className="field-stack">
        Título
        <Input name="title" required maxLength={TITLE_MAX} defaultValue={page?.title} />
      </label>
      <label className="field-stack">
        Etiquetas (separadas por comas)
        <Input name="tags" defaultValue={page?.tags.join(", ")} placeholder="ventas, reunión" />
      </label>
    </>
  );
}
