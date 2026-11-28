import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  BRAND_BUCKET,
  BRAND_FONTS,
  COLOR_NAME_MAX,
  fontStack,
  parseColors,
  parseFonts,
  SIGNED_URL_SECONDS,
  VOICE_MAX,
  type BrandColor,
} from "@/lib/brand/validation";
import { currentRole } from "@/lib/crm/queries";
import { createClient } from "@/lib/supabase/server";
import { box, field } from "../personas/ui";
import { approveDraft, createDraft, removeLogo, saveDraft } from "./actions";
import { LogoUpload } from "./ui";

type Params = { editar?: string; ok?: string; error?: string };
type Props = { searchParams: Promise<Params> };

const COLUMNS = "id, version, status, colors, fonts, voice, voice_examples, avoid, logo_paths, approved_at";

const OK: Record<string, string> = {
  borrador: "Borrador guardado.",
  logo: "Logo quitado del borrador.",
  aprobada: "Versión aprobada. Ahora es la vigente.",
};

type Version = {
  id: string;
  version: number;
  status: string;
  colors: unknown;
  fonts: unknown;
  voice: string | null;
  voice_examples: string[];
  avoid: string[];
  logo_paths: string[];
  approved_at: string | null;
};

export default function MarcaPage(props: Props) {
  return (
    <section>
      <h1>Marca</h1>
      <Suspense fallback={<p>Cargando…</p>}>
        <Marca {...props} />
      </Suspense>
    </section>
  );
}

async function Marca({ searchParams }: Props) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/espacio/marca");
  const { data: ws } = await supabase.from("workspace").select("id").order("created_at").limit(1);
  const workspaceId = ws?.[0]?.id;
  if (!workspaceId) redirect("/espacio");

  const role = await currentRole(supabase, workspaceId);
  // La RLS es la autoridad; esto solo evita mostrar formularios inútiles.
  const canEdit = role === "owner" || role === "employee";

  const [approvedRes, draftRes] = await Promise.all([
    supabase
      .from("brand_kit_version")
      .select(COLUMNS)
      .eq("workspace_id", workspaceId)
      .eq("status", "aprobada")
      .order("version", { ascending: false })
      .limit(1),
    canEdit
      ? supabase
          .from("brand_kit_version")
          .select(COLUMNS)
          .eq("workspace_id", workspaceId)
          .eq("status", "borrador")
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const approved: Version | null = approvedRes.data?.[0] ?? null;
  const draft: Version | null = draftRes.data ?? null;
  const editing = canEdit && Boolean(sp.editar) && draft !== null;

  // URLs firmadas de 1 hora para los logos visibles.
  const paths = [...new Set([...(approved?.logo_paths ?? []), ...(draft?.logo_paths ?? [])])];
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from(BRAND_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
    for (const s of data ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }

  return (
    <>
      {sp.ok && OK[sp.ok] && <p role="status">{OK[sp.ok]}</p>}
      {sp.error && (
        <p role="alert" style={{ color: "#b00" }}>
          {sp.error}
        </p>
      )}
      {approvedRes.error && <p role="alert">No se pudo cargar la marca.</p>}

      <h2>Versión vigente</h2>
      {approved ? <BrandView version={approved} urls={urls} /> : <p>Aún no hay una versión aprobada.</p>}

      {canEdit && (
        <>
          <h2>Borrador</h2>
          {!draft && (
            <form action={createDraft}>
              <p>
                {approved ? "El borrador empieza como copia de la versión vigente." : "Empieza la marca desde cero."}
              </p>
              <button type="submit">Crear borrador</button>
            </form>
          )}
          {draft && !editing && (
            <div style={{ ...box, maxWidth: 680 }}>
              <p>
                Borrador v{draft.version}. <Link href="/espacio/marca?editar=1">Editar borrador</Link>
              </p>
              <BrandView version={draft} urls={urls} />
              <ApproveForm id={draft.id} />
            </div>
          )}
          {editing && draft && <DraftEditor draft={draft} urls={urls} workspaceId={workspaceId} />}
        </>
      )}
    </>
  );
}

function ApproveForm({ id }: { id: string }) {
  return (
    <form action={approveDraft} style={{ marginTop: "1rem" }}>
      <input type="hidden" name="id" value={id} />
      <button type="submit">Aprobar versión</button>{" "}
      <small>Aprueba el owner o quien tenga delegada la aprobación de marca.</small>
    </form>
  );
}

function Swatches({ colors }: { colors: BrandColor[] }) {
  if (!colors.length) return <p>Sin colores.</p>;
  return (
    <ul style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", listStyle: "none", padding: 0 }}>
      {colors.map((c, i) => (
        <li key={`${c.hex}-${i}`} style={{ textAlign: "center", fontSize: "0.85rem" }}>
          <div aria-hidden style={{ width: 64, height: 64, borderRadius: 8, border: "1px solid #ddd", background: c.hex }} />
          <div>{c.name}</div>
          <code>{c.hex}</code>
        </li>
      ))}
    </ul>
  );
}

function Logo({ path, urls }: { path: string; urls: Map<string, string> }) {
  const url = urls.get(path);
  if (!url) return <span>Logo no disponible</span>;
  // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage
  return <img src={url} alt="Logo" style={{ maxWidth: 160, maxHeight: 96, border: "1px solid #eee", padding: 4 }} />;
}

function BrandView({ version, urls }: { version: Version; urls: Map<string, string> }) {
  const colors = parseColors(version.colors);
  const fonts = parseFonts(version.fonts);
  return (
    <div>
      {version.status === "aprobada" && (
        <p>
          <small>
            Versión {version.version}
            {version.approved_at && ` · aprobada el ${new Date(version.approved_at).toLocaleDateString("es")}`}
          </small>
        </p>
      )}
      <h3>Colores</h3>
      <Swatches colors={colors} />

      <h3>Tipografías</h3>
      <p>
        <small>
          Titulares: {fonts.heading || "Sistema"} · Texto: {fonts.body || "Sistema"}
        </small>
      </p>
      <div style={{ ...box, maxWidth: 640 }}>
        <p style={{ fontFamily: fontStack(fonts.heading), fontSize: "1.6rem", fontWeight: 700, margin: 0 }}>
          Un titular de ejemplo para tu marca
        </p>
        <p style={{ fontFamily: fontStack(fonts.body) }}>
          Este es un párrafo de ejemplo. Así se verá el texto de tus publicaciones, páginas y correos con la
          tipografía elegida.
        </p>
      </div>

      <h3>Logos</h3>
      {version.logo_paths.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
          {version.logo_paths.map((p) => (
            <Logo key={p} path={p} urls={urls} />
          ))}
        </div>
      ) : (
        <p>Sin logos.</p>
      )}

      <h3>Voz</h3>
      <p>{version.voice || "Sin descripción de la voz."}</p>
      {version.voice_examples.length > 0 && (
        <>
          <strong>Ejemplos</strong>
          <ul>
            {version.voice_examples.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </>
      )}
      {version.avoid.length > 0 && (
        <>
          <strong>Evitar</strong>
          <ul>
            {version.avoid.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function FontSelect({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <label style={field}>
      {label}
      <select name={name} defaultValue={value}>
        <option value="">Sistema (por defecto)</option>
        {BRAND_FONTS.map((f) => (
          <option key={f.name} value={f.name}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const fieldset = { border: "1px solid #eee", borderRadius: 8, marginBottom: "1rem" };
const row = { display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.5rem" };

function DraftEditor({ draft, urls, workspaceId }: { draft: Version; urls: Map<string, string>; workspaceId: string }) {
  const colors = parseColors(draft.colors);
  const fonts = parseFonts(draft.fonts);
  return (
    <div style={{ ...box, maxWidth: 680 }}>
      <p>
        Editando borrador v{draft.version}. <Link href="/espacio/marca">Ver sin editar</Link>
      </p>

      <form action={saveDraft}>
        <fieldset style={fieldset}>
          <legend>Colores</legend>
          {colors.map((c, i) => (
            <div key={i} style={row}>
              <input type="color" name="color_hex" defaultValue={c.hex.toLowerCase()} aria-label={`Color ${i + 1}`} />
              <input
                name="color_name"
                defaultValue={c.name}
                required
                maxLength={COLOR_NAME_MAX}
                aria-label={`Nombre del color ${i + 1}`}
              />
              <label>
                <input type="checkbox" name="color_remove" value={String(i)} /> Quitar
              </label>
            </div>
          ))}
          <div style={row}>
            <input type="color" name="color_hex" defaultValue="#000000" aria-label="Nuevo color" />
            <input name="color_name" placeholder="Nombre del nuevo color" maxLength={COLOR_NAME_MAX} aria-label="Nombre del nuevo color" />
          </div>
          <small>Para añadir otro color, guarda y aparecerá una fila nueva.</small>
        </fieldset>

        <fieldset style={fieldset}>
          <legend>Tipografías</legend>
          <FontSelect name="font_heading" label="Titulares" value={fonts.heading} />
          <FontSelect name="font_body" label="Texto" value={fonts.body} />
        </fieldset>

        <fieldset style={fieldset}>
          <legend>Voz</legend>
          <label style={field}>
            Cómo hablamos
            <textarea name="voice" rows={3} maxLength={VOICE_MAX} defaultValue={draft.voice ?? ""} />
          </label>
          <label style={field}>
            Ejemplos (uno por línea)
            <textarea name="voice_examples" rows={4} defaultValue={draft.voice_examples.join("\n")} />
          </label>
          <label style={field}>
            Cosas a evitar (una por línea)
            <textarea name="avoid" rows={3} defaultValue={draft.avoid.join("\n")} />
          </label>
        </fieldset>

        <button type="submit">Guardar borrador</button>
      </form>

      <fieldset style={{ ...fieldset, marginTop: "1rem" }}>
        <legend>Logos</legend>
        {draft.logo_paths.length === 0 && <p>Sin logos.</p>}
        {draft.logo_paths.map((p) => (
          <form key={p} action={removeLogo} style={row}>
            <Logo path={p} urls={urls} />
            <input type="hidden" name="path" value={p} />
            <button type="submit">Quitar</button>
          </form>
        ))}
        <LogoUpload workspaceId={workspaceId} />
      </fieldset>

      <p>
        <small>Guarda los cambios del formulario antes de aprobar.</small>
      </p>
      <ApproveForm id={draft.id} />
    </div>
  );
}
