"use client";

// Texto y canal con contador de caracteres en vivo (E1). El servidor vuelve a
// validar el límite con lib/content/validation.
import { useState, type FormEvent } from "react";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { TECHNICAL_TEMPLATE } from "@/lib/content/technical-template";
import { BODY_MAX, CHANNEL_LABEL, CHANNELS, counterFor, counterLabel, type Channel } from "@/lib/content/validation";
import { isKeyProvider, type TextProvider } from "@/lib/generacion/input";
import { generateDraft, useDraft as applyDraft } from "./actions";

const field = { display: "grid", gap: "0.25rem", marginBottom: "0.75rem" } as const;

export function BodyEditor({ body, channel }: { body: string; channel: Channel }) {
  const [text, setText] = useState(body);
  const [ch, setCh] = useState<Channel>(channel);
  const c = counterFor(text, ch);
  return (
    <>
      <label style={field}>
        Canal
        <select name="channel" value={ch} onChange={(e) => setCh(e.currentTarget.value as Channel)}>
          {CHANNELS.map((k) => (
            <option key={k} value={k}>
              {CHANNEL_LABEL[k]}
            </option>
          ))}
        </select>
      </label>
      <label style={field}>
        Texto
        <textarea
          name="body"
          rows={10}
          maxLength={BODY_MAX}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          aria-describedby="contador"
        />
        <small id="contador" aria-live="polite" style={{ color: c.over ? "#b00" : "#555" }}>
          {counterLabel(c)}
          {c.over && ` · te pasas por ${-(c.remaining ?? 0)}`}
        </small>
      </label>
      {!text.trim() && (
        <button type="button" onClick={() => setText(TECHNICAL_TEMPLATE.sections.map(({ label }) => `## ${label}`).join("\n\n"))}>
          Insertar plantilla técnica
        </button>
      )}
    </>
  );
}

const PROVIDER_LABEL: Record<TextProvider, string> = {
  openai_compatible: "OpenAI compatible",
  anthropic: "Anthropic",
  google: "Google",
};

const modelKey = (provider: TextProvider) => `contenido-ia:modelo:${provider}`;

function rememberedModel(provider: TextProvider) {
  try {
    return localStorage.getItem(modelKey(provider)) ?? "";
  } catch {
    return "";
  }
}

export function DraftDialog({ pieceId, providers, providersUnavailable }: {
  pieceId: string;
  providers: TextProvider[];
  providersUnavailable: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button type="button">Generar borrador</button></DialogTrigger>
      <DialogContent title="Generar borrador" description="Genera una propuesta y decide si quieres guardarla en la pieza.">
        {open && (providers.length > 0 ? (
          <DraftForm pieceId={pieceId} providers={providers} />
        ) : (
          <p>{providersUnavailable ? "No se pudieron consultar los proveedores." : "Primero guarda una API key en Generación."}</p>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function DraftForm({ pieceId, providers }: { pieceId: string; providers: TextProvider[] }) {
  const [provider, setProvider] = useState(providers[0]);
  const [model, setModel] = useState(() => rememberedModel(providers[0]));
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const notes = new FormData(event.currentTarget).get("notes");
    setError("");
    setPending(true);
    try {
      localStorage.setItem(modelKey(provider), model.trim());
    } catch {
      // El almacenamiento local es opcional.
    }
    try {
      const result = await generateDraft(pieceId, provider, model, String(notes ?? ""));
      if (result.error) setError(result.error);
      else setText(result.text ?? "");
    } catch {
      setError("No se pudo generar el borrador. Vuelve a intentarlo.");
    } finally {
      setPending(false);
    }
  }

  async function apply(mode: "replace" | "append") {
    setError("");
    setPending(true);
    try {
      const result = await applyDraft(pieceId, text, mode);
      if (result.error) setError(result.error);
      else {
        setText("");
        setSaved(true);
      }
    } catch {
      setError("No se pudo guardar el borrador. Vuelve a intentarlo.");
    } finally {
      setPending(false);
    }
  }

  if (saved) return (
    <>
      <p role="status">Texto guardado en la pieza.</p>
      <DialogClose asChild><button type="button">Listo</button></DialogClose>
    </>
  );

  return (
    <>
      {text ? (
        <>
          <p className="my-3 whitespace-pre-wrap wrap-anywhere">{text}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => apply("replace")}>Reemplazar texto</button>
            <button type="button" disabled={pending} onClick={() => apply("append")}>Añadir al final</button>
            <DialogClose asChild><button type="button" disabled={pending}>Descartar</button></DialogClose>
          </div>
        </>
      ) : (
        <form onSubmit={generate}>
          <fieldset disabled={pending}>
            <label style={field}>
              Proveedor
              <select value={provider} onChange={(event) => {
                const next = event.currentTarget.value;
                if (isKeyProvider(next)) {
                  setProvider(next);
                  setModel(rememberedModel(next));
                }
              }}>
                {providers.map((id) => <option key={id} value={id}>{PROVIDER_LABEL[id]}</option>)}
              </select>
            </label>
            <label style={field}>
              Modelo
              <input required maxLength={80} value={model} onChange={(event) => setModel(event.currentTarget.value)} />
            </label>
            <label style={field}>
              Indicaciones (opcional)
              <textarea name="notes" rows={4} maxLength={8000} />
            </label>
            <button type="submit">Generar</button>
          </fieldset>
        </form>
      )}
      {pending && <p role="status">{text ? "Guardando…" : "Generando…"}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
