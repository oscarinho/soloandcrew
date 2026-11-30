"use client";

import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TITLE_MAX } from "@/lib/pizarra/validation";
import { createWhiteboard, deleteWhiteboard, renameWhiteboard, setWhiteboardArchived, type Result } from "./actions";

function TitleField({ defaultValue, disabled }: { defaultValue?: string; disabled: boolean }) {
  return (
    <label className="mt-4 grid gap-1 text-sm font-medium">
      Título
      <Input name="title" required maxLength={TITLE_MAX} defaultValue={defaultValue} disabled={disabled} autoFocus />
    </label>
  );
}

export function NewWhiteboard() {
  const [result, submit, pending] = useActionState(createWhiteboard, {});
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button><Plus size={16} aria-hidden="true" /> Nueva pizarra</Button>
      </DialogTrigger>
      <DialogContent title="Nueva pizarra" description="Escribe el título de la pizarra nueva.">
        <form action={submit}>
          <TitleField disabled={pending} />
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

function RenameWhiteboard({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [result, submit, pending] = useActionState(async (state: Result, form: FormData) => {
    const next = await renameWhiteboard(id, state, form);
    if (!next.error) setOpen(false);
    return next;
  }, {});
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" aria-label={`Renombrar «${title}»`}><Pencil size={14} aria-hidden="true" /> Renombrar</Button>
      </DialogTrigger>
      <DialogContent title="Renombrar pizarra" description="Cambia el título de la pizarra.">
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

export function WhiteboardActions({ id, title, archived }: { id: string; title: string; archived: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string; operation: "archive" | "delete" }>();
  const [confirm, setConfirm] = useState(false);

  function run(action: () => Promise<Result>, operation: "archive" | "delete") {
    setError(undefined);
    startTransition(async () => {
      const result = await action();
      if (result.error) setError({ message: result.error, operation });
      else if (operation === "delete") setConfirm(false);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <RenameWhiteboard id={id} title={title} />
      <Button variant="secondary" size="sm" aria-label={`${archived ? "Restaurar" : "Archivar"} «${title}»`} disabled={pending} onClick={() => run(() => setWhiteboardArchived(id, !archived), "archive")}>
        {archived ? <ArchiveRestore size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}
        {archived ? "Restaurar" : "Archivar"}
      </Button>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogTrigger asChild>
          <Button variant="secondary" size="sm" aria-label={`Borrar «${title}»`}><Trash2 size={14} aria-hidden="true" /> Borrar</Button>
        </DialogTrigger>
        <DialogContent title="Borrar pizarra" description="Confirma que quieres borrar la pizarra.">
          <p className="mt-3 text-sm">Se borrará «{title}» y todo su contenido. No se puede deshacer.</p>
          {error?.operation === "delete" && <p role="alert" className="mt-2 text-sm text-destructive">{error.message}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="secondary">Cancelar</Button></DialogClose>
            <Button variant="destructive" disabled={pending} onClick={() => run(() => deleteWhiteboard(id), "delete")}>
              {pending ? "Borrando…" : "Borrar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {error && !(confirm && error.operation === "delete") && <p role="alert" className="w-full text-sm text-destructive">{error.message}</p>}
    </div>
  );
}
