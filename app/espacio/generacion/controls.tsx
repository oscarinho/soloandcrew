"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { OPENAI_COMPATIBLE_BASE_URLS } from "@/lib/generacion/base-url";
import { TEXT_PROVIDERS, type TextProvider } from "@/lib/generacion/input";
import { IMAGE_SIZES, type GenKind } from "@/lib/generacion/providers/types";
import { moduleLink } from "@/lib/modules/generacion";
import { deleteGenerationKey, retitleGeneration, saveGenerationKey } from "./actions";

export type CredentialRow = { provider: TextProvider; key_last4: string; base_url: string };

const PROVIDER_LABELS: Record<TextProvider, string> = {
  openai_compatible: "Compatible con OpenAI",
  anthropic: "Anthropic (Claude)",
  google: "Google (Gemini)",
};

const MODEL_HINTS: Record<TextProvider, string> = {
  openai_compatible: "p. ej. gpt-4o-mini",
  anthropic: "p. ej. claude-sonnet-4-5",
  google: "p. ej. gemini-2.0-flash",
};

function CredentialSettings({ credentials, models, setModel }: {
  credentials: CredentialRow[];
  models: Record<TextProvider, string>;
  setModel: (provider: TextProvider, model: string) => void;
}) {
  const [provider, setProvider] = useState<TextProvider>("openai_compatible");
  const [saved, save, saving] = useActionState(saveGenerationKey, {});
  const [deletion, setDeletion] = useState("");
  const [deleting, startDelete] = useTransition();
  const current = credentials.find((row) => row.provider === provider);

  function remove() {
    if (!window.confirm("¿Borrar la clave? El espacio dejará de generar con ella.")) return;
    startDelete(async () => {
      try {
        const form = new FormData();
        form.set("provider", provider);
        const result = await deleteGenerationKey(form);
        setDeletion(result.error ?? result.message ?? "");
      } catch {
        setDeletion("No se pudo confirmar el borrado.");
      }
    });
  }

  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-5 shadow-card">
      <h2>Claves</h2>
      <p>Cada proveedor guarda su propia clave cifrada en el servidor. No se vuelve a mostrar; solo verás los últimos cuatro caracteres. Quien genere en este espacio usará los créditos de esa clave.</p>
      <ul>
        {TEXT_PROVIDERS.map((id) => {
          const row = credentials.find((item) => item.provider === id);
          return (
            <li key={id}>
              {PROVIDER_LABELS[id]}
              {row ? ` · ••••${row.key_last4}` : " · sin clave"}
            </li>
          );
        })}
      </ul>
      <form action={save} onSubmit={() => setDeletion("")}>
        <fieldset disabled={saving || deleting} className="grid max-w-lg gap-3">
          <label className="grid gap-1.5 text-sm font-medium">Proveedor
            <select name="provider" value={provider} onChange={(event) => setProvider(event.target.value as TextProvider)}>
              {TEXT_PROVIDERS.map((id) => <option key={id} value={id}>{PROVIDER_LABELS[id]}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Clave
            <input name="key" type="password" autoComplete="off" spellCheck={false} required />
          </label>
          {provider === "openai_compatible" && (
            <label className="grid gap-1.5 text-sm font-medium">URL base
              <input key={current?.base_url ?? "new"} name="baseUrl" type="url" list="generation-urls"
                defaultValue={current?.base_url} placeholder={OPENAI_COMPATIBLE_BASE_URLS[0]} maxLength={300} />
            </label>
          )}
          <datalist id="generation-urls">{OPENAI_COMPATIBLE_BASE_URLS.map((url) => <option key={url} value={url} />)}</datalist>
          <label className="grid gap-1.5 text-sm font-medium">Modelo sugerido para esta sesión
            <input
              value={models[provider]}
              onChange={(event) => setModel(provider, event.target.value)}
              placeholder={MODEL_HINTS[provider]}
              maxLength={80}
            />
          </label>
          <div>
            <button type="submit">{current ? "Reemplazar" : "Guardar clave"}</button>{" "}
            {current && <button type="button" onClick={remove}>Borrar</button>}
          </div>
        </fieldset>
      </form>
      <p role="status">{deletion || saved.error || saved.message}</p>
    </section>
  );
}

function GenerationForm({
  kind, providers, models,
}: {
  kind: GenKind;
  providers: TextProvider[];
  models: Record<TextProvider, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [provider, setProvider] = useState<TextProvider>(providers[0] ?? "openai_compatible");
  const [output, setOutput] = useState<{ id: string; title: string; text?: string; url?: string | null }>();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const activeProvider = kind === "image" ? "openai_compatible" : provider;
  const model = models[activeProvider] ?? "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      setMessage("");
      setOutput(undefined);
      try {
        const path = kind === "text" ? "texto" : "imagen";
        const response = await fetch(`${moduleLink.href}/api/${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: activeProvider,
            model: String(form.get("model") ?? "").trim() || model,
            prompt: form.get("prompt"),
            size: form.get("size"),
          }),
        });
        const result = await response.json() as { id: string; title: string; text?: string; url?: string | null; error?: string };
        if (!response.ok) {
          setMessage(result.error ?? "No se pudo generar.");
          return;
        }
        setOutput(result);
        setTitle(result.title);
      } catch {
        setMessage("No se pudo confirmar el resultado. Revisa las salidas recientes.");
      } finally {
        router.refresh();
      }
    });
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!output) return;
    start(async () => {
      try {
        const result = await retitleGeneration(output.id, title);
        setMessage(result.error ?? result.message ?? "");
      } catch {
        setMessage("No se pudo confirmar el cambio.");
      }
    });
  }

  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-5 shadow-card">
      <h2>{kind === "text" ? "Generar texto" : "Generar imagen"}</h2>
      {kind === "image" && <p>Las imágenes solo usan «Compatible con OpenAI».</p>}
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="grid max-w-xl gap-3">
          {kind === "text" && providers.length > 1 && (
            <label className="grid gap-1.5 text-sm font-medium">Proveedor
              <select value={provider} onChange={(event) => setProvider(event.target.value as TextProvider)}>
                {providers.map((id) => <option key={id} value={id}>{PROVIDER_LABELS[id]}</option>)}
              </select>
            </label>
          )}
          <label className="grid gap-1.5 text-sm font-medium">Prompt
            <textarea name="prompt" rows={4} maxLength={8000} required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Modelo
            <input
              name="model"
              maxLength={80}
              required={!model.trim()}
              placeholder={model || MODEL_HINTS[activeProvider]}
            />
          </label>
          {kind === "image" && (
            <label>Tamaño{" "}
              <select name="size">{IMAGE_SIZES.map((size) =>
                <option key={size} value={size}>{size.replace("x", " × ")}</option>,
              )}</select>
            </label>
          )}
          <div><button type="submit">{pending ? "Procesando…" : "Generar"}</button></div>
        </fieldset>
      </form>
      {output && (
        <div className="max-w-xl">
          {output.text && <p className="whitespace-pre-wrap wrap-anywhere">{output.text}</p>}
          {output.url && (
            // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage.
            <img src={output.url} alt={output.title} className="max-w-full rounded-control" />
          )}
          {kind === "image" && !output.url && <p>Imagen guardada. La vista previa no está disponible.</p>}
          <form onSubmit={rename}>
            <label>Título{" "}
              <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} disabled={pending} required />
            </label>{" "}
            <button type="submit" disabled={pending}>Guardar título</button>
          </form>
        </div>
      )}
      <p role="status">{message}</p>
    </section>
  );
}

export function GenerationControls({ owner, credentials }: { owner: boolean; credentials: CredentialRow[] }) {
  const [models, setModels] = useState<Record<TextProvider, string>>({
    openai_compatible: "",
    anthropic: "",
    google: "",
  });
  const textProviders = TEXT_PROVIDERS.filter((id) => credentials.some((row) => row.provider === id));
  const hasOpenAI = credentials.some((row) => row.provider === "openai_compatible");

  return (
    <>
      {owner
        ? (
          <CredentialSettings
            credentials={credentials}
            models={models}
            setModel={(provider, model) => setModels((prev) => ({ ...prev, [provider]: model }))}
          />
        )
        : credentials.length > 0 && (
          <p>
            Claves disponibles:{" "}
            {credentials.map((row) => `${PROVIDER_LABELS[row.provider]} (••••${row.key_last4})`).join("; ")}.
          </p>
        )}
      {textProviders.length > 0
        ? <GenerationForm kind="text" providers={textProviders} models={models} />
        : <p>El espacio necesita una clave para generar texto.</p>}
      {hasOpenAI
        ? <GenerationForm kind="image" providers={["openai_compatible"]} models={models} />
        : <p>Para generar imagen hace falta una clave de «Compatible con OpenAI».</p>}
    </>
  );
}
