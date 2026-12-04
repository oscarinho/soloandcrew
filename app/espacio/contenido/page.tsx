import { BriefcaseBusiness, Camera, FileText, Mail, MessageSquare, Music2, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { workspacePromptContext } from "@/lib/byoai/workspace-context";
import { cn } from "@/lib/cn";
import { contentStatusCounts } from "@/lib/content/presentation";
import { plannedLabel, safeTimezone, utcToZoned } from "@/lib/content/time";
import {
  CHANNEL_LABEL,
  CONTENT_STATUS_LABEL,
  CONTENT_STATUSES,
  EDITABLE_STATUSES,
  URL_MAX,
  contentActions,
  parseChannel,
  parseContentStatus,
  type Channel,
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
import { DetailPanel } from "./detail-panel";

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

const channelIcons = {
  linkedin: BriefcaseBusiness,
  instagram: Camera,
  facebook: MessageSquare,
  youtube: Video,
  tiktok: Music2,
  newsletter: Mail,
  otro: FileText,
} satisfies Record<Channel, typeof FileText>;

function StatusBadge({ status }: { status: ContentStatus }) {
  return <Badge variant={status === "revision" ? "soon" : status === "aprobado" || status === "publicado" ? "primary" : "muted"}>
    {CONTENT_STATUS_LABEL[status]}
  </Badge>;
}

function PieceDate({ piece }: { piece: Piece }) {
  return piece.planned_for
    ? <time dateTime={piece.planned_for}>{plannedLabel(piece.planned_for, piece.timezone)}</time>
    : <span>Sin fecha planificada</span>;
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
  const [companies, names, credentials, promptContext, profiles, counts, creator] = await Promise.all([
    creating || role === "contractor" ? companyOptions(supabase, workspaceId) : Promise.resolve([]),
    companyNames(supabase, [...pieces.map((p) => p.company_id), editing?.company_id ?? null]),
    canGenerateDraft ? supabase.from("gen_credential").select("provider").eq("workspace_id", workspaceId)
      .in("provider", TEXT_PROVIDERS) : null,
    canWrite ? workspacePromptContext(supabase, workspace) : null,
    supabase.from("brand_profile").select("id, name, slug, is_default").eq("workspace_id", workspaceId).order("name"),
    Promise.all(CONTENT_STATUSES.map(async (status) => {
      const result = await supabase.from("content_piece").select("id", { head: true, count: "exact" })
        .eq("workspace_id", workspaceId).eq("status", status);
      return { status, count: result.error ? null : result.count };
    })),
    editing ? supabase.from("content_piece").select("created_by").eq("workspace_id", workspaceId)
      .eq("id", editing.id).maybeSingle() : null,
  ]);
  const creatorId = creator?.data?.created_by;
  const creatorProfile = creatorId
    ? await supabase.from("profile").select("display_name").eq("user_id", creatorId).maybeSingle()
    : null;
  const author = creatorProfile?.data?.display_name;
  const statusCounts = contentStatusCounts(counts);
  const feedback = <>
    {sp.ok && OK[sp.ok] && <p role="status" className="notice-success">{OK[sp.ok]}</p>}
    {sp.error && <p role="alert" className="notice-error">{sp.error}</p>}
  </>;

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
      <div className={editing ? "hidden lg:block" : undefined}>
        <PageHeader
          title="Contenido"
          actions={canWrite && !creating ? <Link className="button-link" href="/espacio/contenido?nuevo=1">+ Nueva pieza</Link> : undefined}
        />
        {!editing && feedback}
        {error && <p role="alert" className="notice-error">No se pudieron cargar las piezas.</p>}
        <nav aria-label="Estado" className="mb-5 flex max-w-full items-stretch gap-2 overflow-x-auto p-1 pb-2 lg:grid lg:grid-cols-[auto_repeat(5,minmax(0,1fr))]">
          <Link href="/espacio/contenido" aria-current={!estado ? "page" : undefined} className={cn(
            "inline-flex min-h-11 shrink-0 items-center justify-center rounded-control border px-3 text-sm font-semibold no-underline",
            !estado ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
          )}>Todas</Link>
          {CONTENT_STATUSES.map((status) => {
            const active = estado === status;
            const count = statusCounts[status];
            return (
              <Link
                key={status}
                href={"/espacio/contenido?estado=" + status}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-control border px-3 py-2 text-sm font-semibold whitespace-nowrap no-underline lg:min-h-18 lg:flex-col lg:items-start lg:justify-center lg:gap-1 lg:whitespace-normal",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span>{CONTENT_STATUS_LABEL[status]}</span>
                <span aria-label={count === null ? "Conteo no disponible" : String(count)} className="tabular-nums lg:text-lg">{count ?? "—"}</span>
              </Link>
            );
          })}
        </nav>
        {(!editing || editing.status === "publicado") && promptActions}
        {profiles.error && <p role="alert" className="notice-error">No se pudieron cargar los perfiles de marca.</p>}
      </div>

      {creating && (
        <Card className={cn("my-4 max-w-[680px]", editing && "hidden lg:block")}>
          <h2>Nueva pieza</h2>
          <form action={createPiece} className="mt-3 grid gap-3 [&_button]:min-h-11 [&_input]:w-full [&_select]:w-full [&_textarea]:w-full">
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
            <div className="flex flex-wrap items-center gap-3"><Button type="submit">Guardar</Button><Link href={listHref} className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted" className="inline-flex min-h-11 items-center rounded-control border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground no-underline hover:bg-muted">Cancelar</Link></div>
          </form>
        </Card>
      )}

      <div className={cn("mt-5 grid min-w-0 items-start gap-5", editing && "mt-0 lg:mt-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]")}>
        <div className={cn("min-w-0 space-y-4", editing && "hidden lg:block")}>
          {pieces.length === 0 ? (
            <Card>
              {estado ? <p className="text-sm text-muted-foreground">No hay piezas en este estado.</p> : (
                <EmptyState title="Aún no hay piezas." description="Ideas y borradores para tus canales. Aprobar una pieza nunca la publica."
                  action={canWrite && !creating && <Link className="button-link" href="/espacio/contenido?nuevo=1">Crear mi primera pieza</Link>} />
              )}
            </Card>
          ) : CONTENT_STATUSES.filter((status) => !estado || status === estado).map((status) => {
            const items = pieces.filter((piece) => piece.status === status);
            if (!items.length) return null;
            return (
              <section key={status} aria-labelledby={"lista-" + status} className="min-w-0 rounded-card border border-border bg-card">
                <h2 id={"lista-" + status} className="border-b border-border px-4 py-3">{CONTENT_STATUS_LABEL[status]} ({items.length})</h2>
                <ul className="divide-y divide-border">
                  {items.map((piece) => {
                    const active = editing?.id === piece.id;
                    const channel = parseChannel(piece.channel) ?? "otro";
                    const Icon = channelIcons[channel];
                    const brand = piece.brand_profile_id && brandNames.get(piece.brand_profile_id);
                    const company = piece.company_id && names.get(piece.company_id);
                    const params = new URLSearchParams(estado ? { estado, editar: piece.id } : { editar: piece.id });
                    return (
                      <li key={piece.id} className="min-w-0">
                        <Link
                          href={"/espacio/contenido?" + params}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-[68px] min-w-0 items-center gap-3 px-3 py-2.5 text-foreground no-underline sm:px-4",
                            active ? "bg-sidebar-accent text-sidebar-primary" : "hover:bg-muted",
                          )}
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-control bg-muted text-primary"><Icon size={18} aria-hidden="true" /></span>
                          <div className="min-w-0 flex-1 wrap-anywhere">
                            <strong className="block text-sm">{piece.title}</strong>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span>{CHANNEL_LABEL[channel]}</span>
                              <PieceDate piece={piece} />
                              {brand && <span>{brand}</span>}
                              {company && <span>{company}</span>}
                              <StatusBadge status={piece.status} />
                            </div>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {pieces.length >= LIMIT && <p className="text-sm text-muted-foreground">Se muestran las {LIMIT} piezas más recientes.</p>}
        </div>

        {editing && (
          <PieceDetail
            key={editing.id}
            piece={editing}
            timezone={timezone}
            brands={brands}
            brand={editing.brand_profile_id ? brandNames.get(editing.brand_profile_id) : undefined}
            company={editing.company_id ? (names.get(editing.company_id) ?? null) : null}
            author={author}
            actions={contentActions(editing.status, { canWrite, canApprove })}
            draftProviders={canGenerateDraft ? draftProviders : null}
            draftProvidersUnavailable={Boolean(credentials?.error)}
            aiPrompt={editing.status === "publicado" ? null : promptActions}
            closeHref={listHref}
            feedback={feedback}
          />
        )}
      </div>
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
      <div className="grid gap-3 sm:grid-cols-2">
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
  piece, timezone, company, brand, author, brands, actions, draftProviders,
  draftProvidersUnavailable, closeHref, aiPrompt, feedback,
}: {
  piece: Piece;
  timezone: string | null;
  company: string | null;
  brand?: string;
  author?: string | null;
  brands: BrandOption[];
  actions: ReturnType<typeof contentActions>;
  draftProviders: TextProvider[] | null;
  draftProvidersUnavailable: boolean;
  closeHref: string;
  aiPrompt: React.ReactNode;
  feedback: React.ReactNode;
}) {
  const channel = parseChannel(piece.channel) ?? "otro";
  const heading = <>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span>{CHANNEL_LABEL[channel]}</span>
      <PieceDate piece={piece} />
    </div>
    <h2 id="titulo-pieza" className="my-2 text-2xl leading-tight wrap-anywhere">{piece.title}</h2>
    <div className="flex flex-wrap gap-2 wrap-anywhere">
      <StatusBadge status={piece.status} />
      <Badge className="min-w-0 shrink wrap-anywhere">{safeTimezone(piece.timezone)}</Badge>
      <Badge className="min-w-0 shrink wrap-anywhere">{author ? "Creada por " + author : "Autoría no disponible"}</Badge>
      {brand && <Badge className="min-w-0 shrink wrap-anywhere">{brand}</Badge>}
      {company && <Badge className="min-w-0 shrink wrap-anywhere">{company}</Badge>}
    </div>
  </>;

  const transitions = (actions.sendToReview || actions.approve || actions.markPublished) && (
    <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5 lg:pb-4">
      <div className="flex flex-wrap items-end gap-2">
        {actions.sendToReview && (
          <form action={sendToReview}>
            <input type="hidden" name="id" value={piece.id} />
            <Button type="submit" variant="secondary">Enviar a revisión</Button>
          </form>
        )}
        {actions.approve && (
          <form action={approvePiece}>
            <input type="hidden" name="id" value={piece.id} />
            <Button type="submit" aria-describedby="nota-aprobar">Aprobar</Button>
          </form>
        )}
        {actions.markPublished && (
          <form action={markPublished} className="flex w-full flex-wrap gap-2 sm:flex-nowrap">
            <input type="hidden" name="id" value={piece.id} />
            <Input
              name="published_url"
              type="url"
              required
              placeholder="https://…"
              aria-label="URL de la publicación"
              maxLength={URL_MAX}
              className="min-h-11 sm:flex-1"
            />
            <Button type="submit">Marcar publicada</Button>
          </form>
        )}
      </div>
      {actions.approve && (
        <p id="nota-aprobar" className="mt-2 text-xs text-muted-foreground">
          Al aprobar no se publica sola.{piece.planned_for && " Se conserva la fecha planificada."}
        </p>
      )}
    </div>
  );

  return (
    <DetailPanel closeHref={closeHref} heading={heading} actions={transitions}>
      <div className="min-w-0 space-y-4 wrap-anywhere">
        {feedback}
        {piece.status === "publicado" && piece.published_url && (
          <p>
            Publicada:{" "}
            <a href={piece.published_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center wrap-anywhere">
              {piece.published_url}
            </a>
          </p>
        )}
        {actions.edit ? (
          <form action={updatePiece} className="grid min-w-0 gap-3 [&_button]:min-h-11 [&_input]:w-full [&_select]:w-full [&_textarea]:w-full">
            <input type="hidden" name="id" value={piece.id} />
            <PieceFields key={piece.id + ":" + piece.updated_at} piece={piece} timezone={timezone} brands={brands} />
            <div><Button type="submit" variant="secondary">Guardar cambios</Button></div>
          </form>
        ) : <p className="text-sm whitespace-pre-wrap">{piece.body || "Sin texto."}</p>}

        <div className="flex flex-wrap items-center gap-3 [&_button]:min-h-11">
          <PieceMarkdownExport key={piece.id} title={piece.title} body={piece.body} />
          {draftProviders && (
            <DraftDialog key={piece.id} pieceId={piece.id} providers={draftProviders} providersUnavailable={draftProvidersUnavailable} />
          )}
          {aiPrompt}
        </div>
      </div>
    </DetailPanel>
  );
}
