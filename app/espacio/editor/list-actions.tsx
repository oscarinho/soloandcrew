"use client";

import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { MAX_DESIGN_SIZE, PRESETS } from "@/lib/editor/presets";
import { DESIGN_TITLE_MAX } from "@/lib/editor/schema";
import { createDesign, renameDesign, setDesignArchived, type Result } from "./actions";

function TitleField({ defaultValue, disabled }: { defaultValue?: string; disabled: boolean }) {
  return (
    <label className="mt-4 grid gap-1 text-sm font-medium">
      Título
      <Input name="title" required maxLength={DESIGN_TITLE_MAX} defaultValue={defaultValue} disabled={disabled} autoFocus />
    </label>
  );
}

export function NewDesign() {
  const [result, submit, pending] = useActionState(createDesign, {});
  const [preset, setPreset] = useState("linkedin_post");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button><Plus size={16} aria-hidden="true" /> Nuevo diseño</Button>
      </DialogTrigger>
      <DialogContent title="Nuevo diseño" description="Elige el título y el tamaño del diseño nuevo.">
        <form action={submit}>
          <TitleField disabled={pending} />
          <label className="mt-4 grid gap-1 text-sm font-medium">
            Formato
            <Select name="preset" value={preset} onChange={(event) => setPreset(event.target.value)} disabled={pending}>
              {Object.entries(PRESETS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
              <option value="custom">Tamaño personalizado</option>
            </Select>
          </label>
          {preset === "custom" && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-medium">
                Ancho (px)
                <Input name="width" type="number" min={1} max={MAX_DESIGN_SIZE} step={1} required defaultValue={1200} disabled={pending} />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Alto (px)
                <Input name="height" type="number" min={1} max={MAX_DESIGN_SIZE} step={1} required defaultValue={628} disabled={pending} />
              </label>
            </div>
          )}
          {result.error && <p role="alert" className="mt-2 text-sm text-destructive">{result.error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="secondary">Cancelar</Button></DialogClose>
            <Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RenameDesign({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [result, submit, pending] = useActionState(async (state: Result, form: FormData) => {
    const next = await renameDesign(id, state, form);
    if (!next.error) setOpen(false);
    return next;
  }, {});
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" aria-label={`Renombrar «${title}»`}><Pencil size={14} aria-hidden="true" /> Renombrar</Button>
      </DialogTrigger>
      <DialogContent title="Renombrar diseño" description="Cambia el título del diseño.">
        <form action={submit}>
          <TitleField defaultValue={title} disabled={pending} />
          {result.error && <p role="alert" className="mt-2 text-sm text-destructive">{result.error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="secondary">Cancelar</Button></DialogClose>
            <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DesignActions({ id, title, archived }: { id: string; title: string; archived: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function toggleArchived() {
    setError(undefined);
    startTransition(async () => {
      const result = await setDesignArchived(id, !archived);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <RenameDesign id={id} title={title} />
      <Button variant="secondary" size="sm" aria-label={`${archived ? "Restaurar" : "Archivar"} «${title}»`} disabled={pending} onClick={toggleArchived}>
        {archived ? <ArchiveRestore size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}
        {archived ? "Restaurar" : "Archivar"}
      </Button>
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </div>
  );
}
