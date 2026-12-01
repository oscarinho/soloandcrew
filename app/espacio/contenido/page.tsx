import { Card } from "@/components/ui/card";
import Link from "next/link";
import { FilterPills } from "@/components/ui/filter-pills";
import { PageHeader } from "@/components/ui/page-header";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { workspacePromptContext } from "@/lib/byoai/workspace-context";
import { plannedLabel, utcToZoned } from "@/lib/content/time";
import {
  CHANNEL_LABEL,
  CONTENT_STATUS_LABEL,
  CONTENT_STATUSES,
  EDITABLE_STATUSES,
  URL_MAX,
  contentActions,
  parseChannel,
  parseContentStatus,
  type ContentStatus,
} from "@/lib/content/validation";
import { companyNames, companyOptions, crmPermissions, currentRole } from "@/lib/crm/queries";
import { NAME_MAX } from "@/lib/crm/validation";
import { isKeyProvider, TEXT_PROVIDERS, type TextProvider } from "@/lib/generacion/input";
import { parseUuid } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { approvePiece, createPiece, markPublished, sendToReview, updatePiece } from "./actions";
import { ContentPrompt, PieceMarkdownExport } from "./byoai";
import { ImportJsonDialog } from "./import-json";
import { BodyEditor, DraftDialog } from "./ui";

type Props = {
  searchParams: Promise<{ estado?: string; nuevo?: string; editar?: string; ok?: string; error?: string }>;
};

const COLUMNS = "id, workspace_id, title, body, channel, status, planned_for, timezone, company_id, brand_profile_id, published_url, updated_at";

type Piece = {
  id: string;
  workspace_id: string;
  title: string;
  body: string;
  channel: string;
  status: ContentStatus;
  planned_for: string | null;
  timezone: string;
  company_id: string | null;
  brand_profile_id: string | null;
  published_url: string | null;
  updated_at: string;
};

type BrandOption = { id: string; name: string; slug: string; is_default: boolean };

const LIMIT = 300;

const OK: Record<string, string> = {
  guardada: "Pieza guardada.",
  a_revision: "Cambiaste el texto de una pieza aprobada: volvió a revisión.",
  revision: "Pieza enviada a revisión.",
  aprobada: "Pieza aprobada.",
  publicada: "Pieza marcada como publicada.",
};

export default function ContenidoPage(props: Props) {
  return (
    <section>
      <Suspense fallback={<><PageHeader title="Contenido" /><p>Cargando…</p></>}>
        <Contenido {...props} />
      </Suspense>
    </section>
  );
}

function channelLabel(raw: string): string {
  return CHANNEL_LABEL[parseChannel(raw) ?? "otro"];
}

async function Contenido({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/contenido");
  const [{ data: ws }, { data: profile }] = await Promise.all([
    supabase.from("workspace").select("id, name").order("created_at").limit(1),
    supabase.from("profile").select("timezone").eq("user_id", user.id).maybeSingle(),
  ]);
  const workspace = ws?.[0];
  if (!workspace) redirect("/espacio");
  const workspaceId = workspace.id;
  const timezone = profile?.timezone ?? null;

  const role = await currentRole(supabase, workspaceId);
  const { canWrite } = crmPermissions(role);
  // Aprobar: owner, o employee con delegación 'content' vigente (la RLS solo le
  // deja ver las suyas). La función de la base de datos es la autoridad.
  let canApprove = role === "owner";
  if (role === "employee") {
    const now = new Date().toISOString();
    const { data } = await supabase
      .from("approval_delegation")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("proposal_type", "content")
      .is("revoked_at", null)
      .lte("valid_from", now)
      .or(`valid_until.is.null,valid_until.gt.${now}`)
      .limit(1);
    canApprove = Boolean(data?.length);
  }

  const estado = parseContentStatus(sp.estado);
  let query = supabase.from("content_piece").select(COLUMNS).eq("workspace_id", workspaceId);
  if (estado) query = query.eq("status", estado);
  const { data, error } = await query.order("updated_at", { ascending: false }).limit(LIMIT);
  const pieces: Piece[] = data ?? [];

  const editId = parseUuid(sp.editar);
  let editing: Piece | null = editId ? (pieces.find((p) => p.id === editId) ?? null) : null;
  if (editId && !editing) {
    const { data: one } = await supabase.from("content_piece").select(COLUMNS).eq("workspace_id", workspaceId).eq("id", editId).maybeSingle();
    editing = one ?? null;
  }
  const creating = canWrite && sp.nuevo === "1";
  const canGenerateDraft = editing !== null && editing.workspace_id === workspaceId && editing.status !== "publicado"
    && (role === "owner" || role === "employee");
  const [companies, names, credentials, promptContext, profiles] = await Promise.all([
    creating || role === "contractor" ? companyOptions(supabase, workspaceId) : Promise.resolve([]),
    companyNames(supabase, [...pieces.map((p) => p.company_id), editing?.company_id ?? null]),
    canGenerateDraft ? supabase.from("gen_credential").select("provider").eq("workspace_id", workspaceId)
      .in("provider", TEXT_PROVIDERS) : null,
    canWrite ? workspacePromptContext(supabase, workspace) : null,
    supabase.from("brand_profile").select("id, name, slug, is_default").eq("workspace_id", workspaceId).order("name"),
  ]);
  const draftProviders = credentials?.data?.map(({ provider }) => provider).filter(isKeyProvider) ?? [];
  const listHref = estado ? `/espacio/contenido?estado=${estado}` : "/espacio/contenido";

  const brands = profiles.data ?? [];
  const brandNames = new Map(brands.map(({ id, name }) => [id, name]));
  const promptCompanies = role === "contractor" ? companies : undefined;
  const aiPrompt = promptContext !== null && (role !== "contractor" || companies.length > 0)
    ? <ContentPrompt context={promptContext} companies={promptCompanies} />
    : null;

  const promptActions = (
    <div className="flex flex-wrap items-center gap-3">
      {aiPrompt}
      {canWrite && (role !== "contractor" || companies.length > 0) && <ImportJsonDialog companies={promptCompanies} />}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Contenido"
        actions={canWrite && !creating ? <Link className="button-link" href="/espacio/contenido?nuevo=1">+ Nueva pieza</Link> : undefined}
      />
      {sp.ok && OK[sp.ok] && <p role="status">{OK[sp.ok]}</p>}
      {sp.error && (
        <p role="alert" style={{ color: "#b00" }}>
          {sp.error}
        </p>
      )}
      {error && <p role="alert">No se pudieron cargar las piezas.</p>}

      <FilterPills
        label="Estado"
        className="mb-4"
        items={[null, ...CONTENT_STATUSES].map((s) => ({
          key: s ?? "todas",
          label: s ? CONTENT_STATUS_LABEL[s] : "Todas",
          href: s ? `/espacio/contenido?estado=${s}` : "/espacio/contenido",
          active: s === estado,
        }))}
      />

      {(!editing || editing.status === "publicado") && promptActions}
      {profiles.error && <p role="alert">No se pudieron cargar los perfiles de marca.</p>}

      {creating && (
        <Card className="my-4 max-w-[680px]">
          <h2>Nueva pieza</h2>
          <form action={createPiece}>
            <PieceFields timezone={timezone} brands={brands} />
            {companies.length > 0 && (
              <label className="field-stack">
                Empresa (opcional)
                <select name="company_id" defaultValue="">
                  {/* El contractor solo crea con una empresa de su alcance. */}
                  {role !== "contractor" && <option value="">Sin empresa</option>}
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="submit">Guardar</button> <Link href={listHref}>Cancelar</Link>
          </form>
        </Card>
      )}

      {editing && (
        <PieceDetail
          piece={editing}
          timezone={timezone}
          brands={brands}
          brand={editing.brand_profile_id ? brandNames.get(editing.brand_profile_id) : undefined}
          company={editing.company_id ? (names.get(editing.company_id) ?? null) : null}
          actions={contentActions(editing.status, { canWrite, canApprove })}
          draftProviders={canGenerateDraft ? draftProviders : null}
          draftProvidersUnavailable={Boolean(credentials?.error)}
          aiPrompt={editing.status === "publicado" ? null : promptActions}
          closeHref={listHref}
        />
      )}

      {pieces.length === 0 ? (
        <p>{estado ? "No hay piezas en este estado." : "Aún no hay piezas."}</p>
      ) : (
        CONTENT_STATUSES.filter((s) => !estado || s === estado).map((s) => {
          const items = pieces.filter((p) => p.status === s);
          if (!items.length) return null;
          return (
            <div key={s}>
              <h2>
                {CONTENT_STATUS_LABEL[s]} ({items.length})
              </h2>
              <ul style={{ listStyle: "none", padding: 0 }}>
                {items.map((p) => (
                  <li key={p.id} style={{ borderTop: "1px solid #eee", padding: "0.5rem 0" }}>
                    <Link href={`/espacio/contenido?${estado ? `estado=${estado}&` : ""}editar=${p.id}`}>
                      <strong>{p.title}</strong>
                    </Link>{" "}
                    <small>
                      {channelLabel(p.channel)}
                      {p.planned_for && <> · {plannedLabel(p.planned_for, timezone)}</>}
                      {p.brand_profile_id && brandNames.has(p.brand_profile_id) && <> · {brandNames.get(p.brand_profile_id)}</>}
                      {p.company_id && names.get(p.company_id) && <> · {names.get(p.company_id)}</>}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
      {pieces.length >= LIMIT && <p>Se muestran las {LIMIT} piezas más recientes.</p>}
    </>
  );
}

function PieceFields({ piece, timezone, brands }: { piece?: Piece; timezone: string | null; brands: BrandOption[] }) {
  const brandId = piece ? piece.brand_profile_id : brands.find((brand) => brand.is_default)?.id;
  const planned = piece?.planned_for ? utcToZoned(piece.planned_for, timezone) : null;
  return (
    <>
      <label className="field-stack">
        Título
        <input name="title" required maxLength={NAME_MAX} defaultValue={piece?.title} />
      </label>
      {brands.length > 0 && (!brandId || brands.some((brand) => brand.id === brandId)) && (
        <label className="field-stack">
          Perfil de marca
          <select name="brand_profile_id" defaultValue={brandId ?? ""}>
            <option value="">Sin perfil</option>
            {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name} ({brand.slug})</option>)}
          </select>
        </label>
      )}
      <BodyEditor body={piece?.body ?? ""} channel={parseChannel(piece?.channel) ?? "linkedin"} />
      {piece?.status === "aprobado" ? (
        <p>
          <small>Está aprobada: si cambias el texto, vuelve a revisión.</small>
        </p>
      ) : (
        <label className="field-stack">
          Estado
          <select name="status" defaultValue={piece?.status ?? "idea"}>
            {EDITABLE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CONTENT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      )}
      <div style={{ display: "flex", gap: "0.75rem" }}>
        <label className="field-stack">
          Fecha planificada
          <input name="planned_date" type="date" defaultValue={planned?.date ?? ""} />
        </label>
        <label className="field-stack">
          Hora
          <input name="planned_time" type="time" defaultValue={planned?.time ?? ""} />
        </label>
      </div>
      <p>
        <small>Hora en tu zona ({timezone ?? "America/Guayaquil"}). Sin hora: 09:00.</small>
      </p>
    </>
  );
}

function PieceDetail({
  piece,
  timezone,
  company,
  brand,
  brands,
  actions,
  draftProviders,
  draftProvidersUnavailable,
  closeHref,
  aiPrompt,
}: {
  piece: Piece;
  timezone: string | null;
  company: string | null;
  brand?: string;
  brands: BrandOption[];
  actions: ReturnType<typeof contentActions>;
  draftProviders: TextProvider[] | null;
  draftProvidersUnavailable: boolean;
  closeHref: string;
  aiPrompt: React.ReactNode;
}) {
  return (
    <Card className="my-4 max-w-[680px]">
      <h2>{piece.title}</h2>
      <p>
        {CONTENT_STATUS_LABEL[piece.status]} · {channelLabel(piece.channel)}
        {piece.planned_for && <> · {plannedLabel(piece.planned_for, timezone)}</>}
        {brand && <> · {brand}</>}
        {company && <> · {company}</>}
      </p>
      {piece.status === "publicado" && piece.published_url && (
        <p>
          Publicada:{" "}
          <a href={piece.published_url} target="_blank" rel="noopener noreferrer">
            {piece.published_url}
          </a>
        </p>
      )}

      {actions.edit ? (
        <form action={updatePiece}>
          <input type="hidden" name="id" value={piece.id} />
          <PieceFields key={`${piece.id}:${piece.updated_at}`} piece={piece} timezone={timezone} brands={brands} />
          <button type="submit">Guardar cambios</button> <Link href={closeHref}>Cerrar</Link>
        </form>
      ) : (
        <>
          <p style={{ whiteSpace: "pre-wrap" }}>{piece.body || "Sin texto."}</p>
          <Link href={closeHref}>Cerrar</Link>
        </>
      )}

      <PieceMarkdownExport key={piece.id} title={piece.title} body={piece.body} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "1rem", alignItems: "center" }}>
        {draftProviders && (
          <DraftDialog key={piece.id} pieceId={piece.id} providers={draftProviders} providersUnavailable={draftProvidersUnavailable} />
        )}
        {aiPrompt}
        {actions.sendToReview && (
          <form action={sendToReview}>
            <input type="hidden" name="id" value={piece.id} />
            <button type="submit">Enviar a revisión</button>
          </form>
        )}
        {actions.approve && (
          <form action={approvePiece}>
            <input type="hidden" name="id" value={piece.id} />
            <button type="submit">Aprobar</button>
          </form>
        )}
        {actions.markPublished && (
          <form action={markPublished} style={{ display: "flex", gap: "0.5rem" }}>
            <input type="hidden" name="id" value={piece.id} />
            <input
              name="published_url"
              type="url"
              required
              placeholder="https://…"
              aria-label="URL de la publicación"
              maxLength={URL_MAX}
            />
            <button type="submit">Marcar publicada</button>
          </form>
        )}
      </div>
    </Card>
  );
}
