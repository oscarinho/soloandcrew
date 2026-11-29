"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { GENERATION_BASE_URLS } from "@/lib/generacion/base-url";
import { IMAGE_SIZES, type GenKind } from "@/lib/generacion/providers/types";
import { moduleLink } from "@/lib/modules/generacion";
import { deleteGenerationKey, retitleGeneration, saveGenerationKey } from "./actions";

type Credential = { key_last4: string; base_url: string };
type Output = { id: string; title: string; text?: string; url?: string | null };

function CredentialSettings({ credential, model, setModel }: {
  credential?: Credential; model: string; setModel: (model: string) => void;
}) {
  const [saved, save, saving] = useActionState(saveGenerationKey, {});
  const [deletion, setDeletion] = useState("");
  const [deleting, startDelete] = useTransition();

  function remove() {
    if (!window.confirm("¿Borrar la clave? El espacio dejará de generar con ella.")) return;
    startDelete(async () => {
      try {
        const result = await deleteGenerationKey();
        setDeletion(result.error ?? result.message ?? "");
      } catch {
        setDeletion("No se pudo confirmar el borrado.");
      }
    });
  }

  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-5 shadow-card">
      <h2>Claves</h2>
      <h3>OpenAI compatible</h3>
      <p>La clave se guarda cifrada en el servidor y no se vuelve a mostrar. Quien genere en este espacio usará los créditos de esta clave.</p>
      {credential && <p>Clave actual · ••••{credential.key_last4}</p>}
      <form action={save} onSubmit={() => setDeletion("")}>
        <fieldset disabled={saving || deleting} className="grid max-w-lg gap-3">
          <label className="grid gap-1.5 text-sm font-medium">Clave
            <input name="key" type="password" autoComplete="off" spellCheck={false} required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">URL base
            <input name="baseUrl" type="url" list="generation-urls" defaultValue={credential?.base_url}
              placeholder={GENERATION_BASE_URLS[0]} maxLength={300} />
          </label>
          <datalist id="generation-urls">{GENERATION_BASE_URLS.map((url) => <option key={url} value={url} />)}</datalist>
          <label className="grid gap-1.5 text-sm font-medium">Modelo sugerido para esta sesión
            <input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Identificador del modelo" maxLength={80} />
          </label>
          <div>
            <button type="submit">{credential ? "Reemplazar" : "Guardar clave"}</button>{" "}
            {credential && <button type="button" onClick={remove}>Borrar</button>}
          </div>
        </fieldset>
      </form>
      <p role="status">{deletion || saved.error || saved.message}</p>
    </section>
  );
}

function GenerationForm({ kind, model }: { kind: GenKind; model: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [output, setOutput] = useState<Output>();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");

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
          body: JSON.stringify({ model: String(form.get("model") ?? "").trim() || model, prompt: form.get("prompt"), size: form.get("size") }),
        });
        const result = await response.json() as Output & { error?: string };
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
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="grid max-w-xl gap-3">
          <label className="grid gap-1.5 text-sm font-medium">Prompt
            <textarea name="prompt" rows={4} maxLength={8000} required />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Modelo
            <input name="model" maxLength={80} required={!model.trim()} placeholder={model || "Identificador del modelo"} />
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

export function GenerationControls({ owner, credential }: { owner: boolean; credential?: Credential }) {
  const [model, setModel] = useState("");
  return (
    <>
      {owner
        ? <CredentialSettings credential={credential} model={model} setModel={setModel} />
        : credential && <p>Hay una clave de OpenAI compatible terminada en {credential.key_last4}.</p>}
      {credential
        ? <><GenerationForm kind="text" model={model} /><GenerationForm kind="image" model={model} /></>
        : <p>El espacio necesita una clave para generar.</p>}
    </>
  );
}
