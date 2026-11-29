// Piezas compartidas de /espacio/personas (lista y ficha). Estilos simples, como app/espacio/ajustes.
import { NAME_MAX, TEXT_MAX } from "@/lib/crm/validation";

export const box = { border: "1px solid #ddd", borderRadius: 8, padding: "1rem", marginBottom: "1rem", maxWidth: 520 };
export const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem" };

export const OK_MESSAGES: Record<string, string> = {
  empresa: "Empresa guardada.",
  contacto: "Contacto guardado.",
  oportunidad: "Oportunidad guardada.",
  etapa: "Etapa actualizada.",
  conversacion: "Conversación registrada.",
};

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {ok && OK_MESSAGES[ok] && <p role="status">{OK_MESSAGES[ok]}</p>}
      {error && (
        <p role="alert" style={{ color: "#b00" }}>
          {error}
        </p>
      )}
    </>
  );
}

export type ContactValues = {
  full_name: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  notes: string | null;
  company_id: string | null;
};

export function ContactFields({
  companies,
  values,
}: {
  companies: { id: string; name: string }[];
  values?: ContactValues;
}) {
  return (
    <>
      <label style={field}>
        Nombre
        <input name="full_name" required maxLength={NAME_MAX} defaultValue={values?.full_name} />
      </label>
      <label style={field}>
        Correo
        <input name="email" type="email" maxLength={254} defaultValue={values?.email ?? ""} />
      </label>
      <label style={field}>
        Teléfono
        <input name="phone" maxLength={40} defaultValue={values?.phone ?? ""} />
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
        Fuente
        <input name="source" maxLength={200} placeholder="referido, web, evento…" defaultValue={values?.source ?? ""} />
      </label>
      <label style={field}>
        Notas
        <textarea name="notes" maxLength={TEXT_MAX} rows={3} defaultValue={values?.notes ?? ""} />
      </label>
    </>
  );
}
