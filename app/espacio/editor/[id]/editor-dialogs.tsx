"use client";

import { LayoutTemplate, Library, Save, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PALETTE, normalizeHex } from "@/lib/editor/colors";
import type { ImportItem } from "@/lib/editor/import";
import { TEMPLATE_NAME_MAX, type DesignDocument } from "@/lib/editor/schema";
import { listImportable, listTemplates, loadTemplate, saveTemplate, type TemplateSummary } from "../actions";

export function ColorField({ label, value, onChange, disabled }: {
  label: string; value: string; onChange: (color: string) => void; disabled?: boolean;
}) {
  return (
    <fieldset className="grid gap-1 text-sm" disabled={disabled}>
      <legend className="font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-1">
        {PALETTE.map((color) => (
          <button key={color} type="button" title={color} aria-label={`${label}: ${color}`} aria-pressed={value === color}
            className="size-6 cursor-pointer rounded-full border border-border aria-pressed:ring-2 aria-pressed:ring-primary"
            style={{ background: color }} onClick={() => onChange(color)} />
        ))}
        <input type="color" aria-label={`${label}: color libre`} value={value} className="h-7 w-9 cursor-pointer"
          onChange={(event) => { const color = normalizeHex(event.target.value); if (color) onChange(color); }} />
      </div>
    </fieldset>
  );
}

export function ImportDialog({ source, onPick, disabled }: {
  source: "library" | "generated"; onPick: (item: ImportItem) => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ loading: boolean; items: ImportItem[]; message?: string }>({ loading: false, items: [] });
  const label = source === "library" ? "Importar de la biblioteca" : "Importar de lo generado";

  async function load(next: boolean) {
    setOpen(next);
    if (!next) return;
    setState({ loading: true, items: [] });
    try {
      const result = await listImportable(source);
      if (result.error) setState({ loading: false, items: [], message: result.error });
      else if (!result.available) setState({ loading: false, items: [], message: "Esta sección no está disponible. Usa «Subir imagen»." });
      else setState({ loading: false, items: result.items, message: result.items.length ? undefined : "No hay imágenes PNG o JPG." });
    } catch {
      setState({ loading: false, items: [], message: "No se pudieron cargar las imágenes." });
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => void load(next)}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" disabled={disabled}>
          {source === "library" ? <Library size={14} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />} {label}
        </Button>
      </DialogTrigger>
      <DialogContent title={label} description="Elige una imagen para añadirla como capa." className="max-w-2xl">
        {state.loading && <p role="status" className="mt-3 text-sm text-muted-foreground">Cargando…</p>}
        {state.message && <p role="status" className="mt-3 text-sm">{state.message}</p>}
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {state.items.map((item) => (
            <li key={`${item.bucket}/${item.path}`}>
              <button type="button" className="grid w-full cursor-pointer gap-1 rounded-control border border-border p-2 text-left text-xs hover:bg-muted"
                onClick={() => { onPick(item); setOpen(false); }}>
                {item.url
                  // eslint-disable-next-line @next/next/no-img-element -- URL firmada y temporal de Storage.
                  ? <img src={item.url} alt="" className="aspect-square w-full object-contain" />
                  : <span className="aspect-square w-full bg-muted" />}
                <span className="truncate">{item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function SaveTemplateDialog({ designId, getDocument }: { designId: string; getDocument: () => DesignDocument }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();

  async function submit(form: FormData) {
    setPending(true);
    setMessage(undefined);
    try {
      const result = await saveTemplate(designId, String(form.get("name") ?? ""), getDocument());
      if (result.error) setMessage(result.error);
      else setOpen(false);
    } catch {
      setMessage("No se pudo guardar la plantilla.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setMessage(undefined); }}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm"><Save size={14} aria-hidden="true" /> Guardar como plantilla</Button>
      </DialogTrigger>
      <DialogContent title="Guardar como plantilla" description="Escribe el nombre de la plantilla.">
        <form action={submit}>
          <label className="mt-4 grid gap-1 text-sm font-medium">
            Nombre
            <Input name="name" required maxLength={TEMPLATE_NAME_MAX} disabled={pending} autoFocus />
          </label>
          {message && <p role="alert" className="mt-2 text-sm text-destructive">{message}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="secondary">Cancelar</Button></DialogClose>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ApplyTemplateDialog({ onApply }: { onApply: (document: DesignDocument) => void }) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<TemplateSummary[] | null>(null);
  const [chosen, setChosen] = useState<TemplateSummary | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();

  async function toggle(next: boolean) {
    setOpen(next);
    setChosen(null);
    setMessage(undefined);
    if (!next) return;
    setTemplates(null);
    try {
      const result = await listTemplates();
      if (result.error) setMessage(result.error);
      setTemplates(result.templates ?? []);
    } catch {
      setMessage("No se pudieron cargar las plantillas.");
      setTemplates([]);
    }
  }

  async function apply() {
    if (!chosen) return;
    setPending(true);
    try {
      const result = await loadTemplate(chosen.id);
      if (result.document) {
        onApply(result.document);
        setOpen(false);
      } else setMessage(result.error);
    } catch {
      setMessage("No se pudo cargar la plantilla.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => void toggle(next)}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm"><LayoutTemplate size={14} aria-hidden="true" /> Aplicar plantilla</Button>
      </DialogTrigger>
      <DialogContent title="Aplicar plantilla" description="Elige una plantilla para sustituir las capas del diseño.">
        {chosen ? (
          <div className="mt-3 grid gap-3 text-sm">
            <p>Se sustituirán todas las capas y el fondo de este diseño por los de «{chosen.name}». Las capas actuales se perderán.</p>
            {message && <p role="alert" className="text-destructive">{message}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setChosen(null)}>Volver</Button>
              <Button variant="destructive" disabled={pending} onClick={() => void apply()}>{pending ? "Aplicando…" : "Sustituir capas"}</Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 grid gap-2 text-sm">
            {templates === null && !message && <p role="status" className="text-muted-foreground">Cargando…</p>}
            {message && <p role="alert" className="text-destructive">{message}</p>}
            {templates?.length === 0 && !message && <p>Aún no hay plantillas. Usa «Guardar como plantilla».</p>}
            {templates?.map((template) => (
              <Button key={template.id} variant="secondary" className="justify-between" onClick={() => setChosen(template)}>
                <span className="truncate">{template.name}</span>
                <span className="text-muted-foreground">{template.width}×{template.height}</span>
              </Button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
