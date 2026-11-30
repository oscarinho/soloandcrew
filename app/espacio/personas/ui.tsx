import { buildMailto } from "@/lib/byoai/mailto";
import { Input, Select, Textarea } from "@/components/ui/input";
// Piezas compartidas de /espacio/personas (lista y ficha). Estilos simples, como app/espacio/ajustes.
import { NAME_MAX, TEXT_MAX } from "@/lib/crm/validation";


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
      {ok && OK_MESSAGES[ok] && <p role="status" className="notice-success">{OK_MESSAGES[ok]}</p>}
      {error && (
        <p role="alert" className="notice-error">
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
      <label className="field-stack">
        Nombre
        <Input name="full_name" required maxLength={NAME_MAX} defaultValue={values?.full_name} />
      </label>
      <label className="field-stack">
        Correo
        <Input name="email" type="email" maxLength={254} defaultValue={values?.email ?? ""} />
      </label>
      <label className="field-stack">
        Teléfono
        <Input name="phone" maxLength={40} defaultValue={values?.phone ?? ""} />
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
        Fuente
        <Input name="source" maxLength={200} placeholder="referido, web, evento…" defaultValue={values?.source ?? ""} />
      </label>
      <label className="field-stack">
        Notas
        <Textarea name="notes" maxLength={TEXT_MAX} rows={3} defaultValue={values?.notes ?? ""} />
      </label>
    </>
  );
}


export function WriteEmail({ email, nextStep }: { email: string | null; nextStep: string }) {
  const href = buildMailto(email, "Seguimiento", nextStep);
  return href ? <>{" · "}<a href={href}>Escribir correo</a></> : null;
}
