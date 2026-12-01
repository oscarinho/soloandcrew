import Link from "next/link";
import { parseUuid } from "@/lib/profile";
import type { Database } from "@/lib/supabase/types";
import { saveBrandProfile } from "./profile-actions";

type Profile = Omit<Database["public"]["Tables"]["brand_profile"]["Row"], "workspace_id" | "created_at" | "updated_at" | "created_by">;

const KINDS = {
  company_of_one: "Company of one",
  marca_personal: "Marca personal",
  otra: "Otra",
} as const;

export function BrandProfiles({ profiles, canEdit, unavailable, selected, error, saved }: {
  profiles: Profile[];
  canEdit: boolean;
  unavailable: boolean;
  selected?: string;
  error?: string;
  saved?: boolean;
}) {
  const selectedId = parseUuid(selected);
  const editing = profiles.find((profile) => profile.id === selectedId);
  return (
    <section id="perfiles" className="my-4 space-y-3">
      <h2>Perfiles de marca</h2>
      {saved && <p role="status">Perfil de marca guardado.</p>}
      {error && <p role="alert" className="notice-error">{error}</p>}
      {unavailable && <p role="alert">No se pudieron cargar los perfiles de marca.</p>}
      {!unavailable && profiles.length === 0 && <p>Aún no hay perfiles de marca.</p>}
      {profiles.length > 0 && (
        <ul className="space-y-2">
          {profiles.map((profile) => {
            const kind = KINDS[profile.kind as keyof typeof KINDS];
            const contact = profile.contact_email ?? profile.workspace_email;
            return (
              <li key={profile.id}>
                <strong>{profile.name}</strong> · {profile.slug} · {kind}
                {profile.is_default && " · Predeterminado"}
                {profile.domain && ` · ${profile.domain}`}
                {contact && <p>Contacto · {contact}</p>}
                {canEdit && <> · <Link href={`/espacio/marca?perfil=${profile.id}#perfiles`}>Editar {profile.name}</Link></>}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && !unavailable && (
        <>
          {selected !== "nuevo" && <Link href="/espacio/marca?perfil=nuevo#perfiles">+ Nuevo perfil</Link>}
          {(selected === "nuevo" || editing) && (
            <ProfileForm key={editing?.id ?? "nuevo"} profile={editing} />
          )}
        </>
      )}
    </section>
  );
}

function ProfileForm({ profile }: { profile?: Profile }) {
  return (
    <form action={saveBrandProfile} className="my-3 max-w-xl rounded-control border border-border p-3">
      <h3>{profile ? `Editar ${profile.name}` : "Nuevo perfil"}</h3>
      {profile && <input type="hidden" name="id" value={profile.id} />}
      <label className="field-stack">
        Nombre
        <input name="name" required maxLength={80} defaultValue={profile?.name} />
      </label>
      <label className="field-stack">
        Slug
        <input name="slug" required maxLength={40} pattern={"[a-z0-9\\-]{1,40}"} defaultValue={profile?.slug} />
      </label>
      <label className="field-stack">
        Tipo
        <select name="kind" defaultValue={profile?.kind ?? "otra"}>
          {Object.entries(KINDS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
      <label className="field-stack">
        Dominio
        <input name="domain" maxLength={253} placeholder="ejemplo.com" defaultValue={profile?.domain ?? ""} />
      </label>
      <label className="field-stack">
        Correo de Google Workspace
        <input name="workspace_email" type="email" defaultValue={profile?.workspace_email ?? ""} />
      </label>
      <label className="field-stack">
        Voz
        <textarea name="voice" rows={3} defaultValue={profile?.voice ?? ""} />
      </label>
      <label className="field-stack">
        Ejemplos (uno por línea)
        <textarea name="voice_examples" rows={3} defaultValue={profile?.voice_examples.join("\n")} />
      </label>
      <label className="field-stack">
        Evitar (una regla por línea)
        <textarea name="avoid" rows={3} defaultValue={profile?.avoid.join("\n")} />
      </label>
      <label className="field-stack">
        Correo de contacto
        <input name="contact_email" type="email" defaultValue={profile?.contact_email ?? ""} />
        <small>Si queda vacío, se usa el correo de Google Workspace.</small>
      </label>
      <p><label><input name="is_default" type="checkbox" defaultChecked={profile?.is_default} /> Predeterminado</label></p>
      <button type="submit">Guardar perfil</button> <Link href="/espacio/marca#perfiles">Cancelar</Link>
    </form>
  );
}
