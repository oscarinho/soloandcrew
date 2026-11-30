"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type DragEvent, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card as UiCard } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import type { Database } from "@/lib/supabase/types";
import { cardTaskBadge, effectiveDue } from "@/lib/tableros/task-link";
import {
  archiveBoardCard, changeBoardCardTask, deleteBoardList, moveBoardCard, saveBoardCard, saveBoardList, setBoardArchived, shiftBoardList,
} from "../actions";

type Tables = Database["public"]["Tables"];
type Card = Pick<Tables["board_card"]["Row"], "id" | "list_id" | "title" | "description" | "due_on" | "labels" | "task_id"> & {
  task: Pick<Tables["task"]["Row"], "status" | "due_on"> | null;
};
type TaskOption = Pick<Tables["task"]["Row"], "id" | "title">;
const badgeTone = {
  neutral: "border-border bg-muted text-foreground",
  info: "border-blue-300 bg-blue-50 text-blue-900",
  success: "border-green-300 bg-green-50 text-green-900",
};
type Column = { id: string; name: string };
type Result = { error?: string };
type Run = (operation: () => Promise<Result>, onSuccess?: () => void) => void;

function submitForm(event: FormEvent<HTMLFormElement>, run: Run, operation: (form: FormData) => Promise<Result>, reset = false) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  run(() => operation(data), reset ? () => form.reset() : undefined);
}

function MoveMenu({ card, columns, cards, move, pending }: {
  card: Card; columns: Column[]; cards: Card[];
  move: (column: string, before?: string) => void; pending: boolean;
}) {
  const [destination, setDestination] = useState(card.list_id);
  const [anchor, setAnchor] = useState("");
  const targets = cards.filter((entry) => entry.list_id === destination && entry.id !== card.id);

  return (
    <details className="space-y-2">
      <summary className="cursor-pointer text-sm font-semibold text-primary">Mover a…</summary>
      <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        move(destination, anchor || undefined);
      }}>
        <label>Columna{" "}
          <Select value={destination} onChange={(event) => { setDestination(event.target.value); setAnchor(""); }} disabled={pending}>
            {columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}
          </Select>
        </label>
        <label>Posición{" "}
          <Select value={anchor} onChange={(event) => setAnchor(event.target.value)} disabled={pending}>
            <option value="">Al final</option>
            {targets.map((target) => <option key={target.id} value={target.id}>Antes de {target.title}</option>)}
          </Select>
        </label>
        <Button type="submit" variant="secondary" disabled={pending}>Mover tarjeta</Button>
      </form>
    </details>
  );
}

function CardSchedule({ card, today }: { card: Card; today: string }) {
  const badge = cardTaskBadge(card.task);
  const due = effectiveDue(card, card.task);
  const overdue = Boolean(due && due < today && card.task?.status !== "hecho");

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {card.task_id && (
        <>
          <Badge className={badgeTone[badge.tone]}>{badge.label}</Badge>
          <Link className="relative z-10 text-primary underline" href="/espacio/tareas" draggable={false}>Ver en Tareas</Link>
        </>
      )}
      {due && (
        <Badge variant={overdue ? "alert" : "muted"}>
          <time dateTime={due}>{due.split("-").reverse().join("/")}</time>
          {overdue && " · Vencida"}
        </Badge>
      )}
    </div>
  );
}

function CardLabels({ labels }: { labels: string[] }) {
  if (!labels.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {labels.map((label, index) => <Badge className="max-w-full" variant="primary" key={index}>{label}</Badge>)}
    </div>
  );
}

function CardDetail({ boardId, card, columns, cards, availableTasks, editCards, pending, today, run, message, close }: {
  boardId: string; card: Card; columns: Column[]; cards: Card[]; availableTasks: TaskOption[];
  editCards: boolean; pending: boolean; today: string; run: Run; message: string; close: () => void;
}) {
  return (
    <DialogContent title={card.title} description="Detalle de la tarjeta" className="max-w-lg [overflow-wrap:anywhere]">
      <div className="mt-3 grid gap-3">
        <CardSchedule card={card} today={today} />
        <CardLabels labels={card.labels} />
        {editCards ? (
          <>
            <form className="text-sm" key={JSON.stringify(card)}
              onSubmit={(event) => submitForm(event, run, (form) => saveBoardCard(boardId, card.list_id, card.id, form))}>
              <fieldset disabled={pending} className="grid gap-3">
                <label className="grid gap-1">Título <Input name="title" defaultValue={card.title} maxLength={200} required /></label>
                <label className="grid gap-1">Descripción <Textarea name="description" defaultValue={card.description ?? ""} /></label>
                {!card.task_id && <label className="grid gap-1">Fecha límite <Input type="date" name="due" defaultValue={card.due_on ?? ""} /></label>}
                <label className="grid gap-1">Etiquetas separadas por comas <Input name="labels" defaultValue={card.labels.join(", ")} /></label>
                <Button type="submit" className="justify-self-start">Guardar tarjeta</Button>
              </fieldset>
            </form>
            <div className="grid gap-2 border-t border-border pt-3 text-sm">
              {card.task_id ? (
                <Button variant="quiet" size="sm" className="justify-self-start" disabled={pending}
                  onClick={() => run(() => changeBoardCardTask(boardId, card.id, { kind: "unlink" }))}>Quitar enlace</Button>
              ) : (
                <>
                  <Button variant="secondary" size="sm" className="justify-self-start" disabled={pending}
                    onClick={() => run(() => changeBoardCardTask(boardId, card.id, { kind: "create" }))}>Crear tarea</Button>
                  <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => submitForm(event, run, (form) =>
                    changeBoardCardTask(boardId, card.id, { kind: "link", task: String(form.get("task") ?? "") }))}>
                    <label className="grid min-w-0 flex-1 gap-1">Enlazar con tarea…
                      <Select name="task" defaultValue="" required disabled={pending || availableTasks.length === 0}>
                        <option value="">{availableTasks.length ? "Elige una tarea" : "Sin tareas pendientes disponibles"}</option>
                        {availableTasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
                      </Select>
                    </label>
                    <Button type="submit" variant="secondary" disabled={pending || availableTasks.length === 0}>Enlazar</Button>
                  </form>
                </>
              )}
            </div>
            <MoveMenu card={card} columns={columns} cards={cards} pending={pending}
              move={(column, before) => run(() => moveBoardCard(boardId, card.id, column, before), close)} />
            <Button variant="quiet" size="sm" className="justify-self-start" disabled={pending}
              onClick={() => run(() => archiveBoardCard(boardId, card.id), close)}>Archivar tarjeta</Button>
            <div role="status" className="text-sm text-muted-foreground">{pending ? "Guardando…" : message}</div>
          </>
        ) : (
          <div className="grid gap-2 text-sm">
            <p className="whitespace-pre-wrap">{card.description || "Sin descripción"}</p>
            {!effectiveDue(card, card.task) && <p className="text-muted-foreground">Sin fecha límite</p>}
            {card.labels.length === 0 && <p className="text-muted-foreground">Sin etiquetas</p>}
          </div>
        )}
      </div>
    </DialogContent>
  );
}

export function Kanban({ boardId, archived, columns, cards, availableTasks, manage, editCards, today }: {
  boardId: string; archived: boolean; columns: Column[]; cards: Card[]; availableTasks: TaskOption[];
  manage: boolean; editCards: boolean; today: string;
}) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState<string>();
  const [openedCard, setOpenedCard] = useState<string>();
  const dragged = useRef(false);
  const [over, setOver] = useState<string>();

  const run: Run = (operation, onSuccess) => {
    start(async () => {
      setMessage("");
      try {
        const result = await operation();
        if (result.error) setMessage(result.error);
        else onSuccess?.();
      } catch {
        setMessage("No se pudo confirmar el cambio. Recarga el tablero.");
      }
    });
  };

  function dropAt(event: DragEvent, list: string, before?: string) {
    if (!dragging || pending) return;
    event.preventDefault();
    event.stopPropagation();
    setDragging(undefined);
    setOver(undefined);
    if (before !== dragging) run(() => moveBoardCard(boardId, dragging, list, before));
  }

  function dragOver(event: DragEvent, target: string) {
    if (!dragging || pending) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    setOver(target);
  }

  return (
    <>
      {archived && <Badge>Tablero archivado</Badge>}
      {manage && (
        <div className="mb-2 flex flex-wrap items-start gap-2">
          <details className="rounded-control px-2 py-1 text-sm">
            <summary className="cursor-pointer font-semibold text-primary">Añadir columna</summary>
            <form className="mt-2 flex flex-wrap items-end gap-2"
              onSubmit={(event) => submitForm(event, run, (form) => saveBoardList(boardId, null, form), true)}>
              <label className="grid gap-1">Nombre de columna <Input name="name" maxLength={80} required disabled={pending} /></label>
              <Button type="submit" variant="secondary" disabled={pending}>Añadir columna</Button>
            </form>
          </details>
          <Button variant="quiet" size="sm" disabled={pending} onClick={() => run(() => setBoardArchived(boardId, !archived))}>
            {archived ? "Desarchivar tablero" : "Archivar tablero"}
          </Button>
        </div>
      )}
      {!openedCard && <p role="status" className="text-sm text-muted-foreground">{pending ? "Guardando…" : message}</p>}
      <div className="flex items-start gap-4 overflow-x-auto px-1 pt-2 pb-5">
        {columns.map((column, index) => {
          const columnCards = cards.filter((card) => card.list_id === column.id);
          return (
            <section key={column.id} aria-labelledby={`column-${column.id}`}
              className="w-[min(19rem,75vw)] shrink-0 space-y-3 rounded-card border border-border bg-muted p-3 [overflow-wrap:anywhere]"
              onDragOver={(event) => dragOver(event, column.id)}
              onDrop={(event) => dropAt(event, column.id)}>
              <header className="px-1">
                <h2 id={`column-${column.id}`} className="font-bold">{column.name}</h2>
                {manage && (
                  <details className="mt-1 space-y-2 text-xs">
                    <summary className="cursor-pointer text-muted-foreground">Opciones de columna</summary>
                    <div className="flex gap-1">
                      <Button variant="secondary" size="sm" aria-label={`Mover ${column.name} a la izquierda`} disabled={pending || index === 0}
                        onClick={() => run(() => shiftBoardList(boardId, column.id, -1))}>←</Button>
                      <Button variant="secondary" size="sm" aria-label={`Mover ${column.name} a la derecha`} disabled={pending || index === columns.length - 1}
                        onClick={() => run(() => shiftBoardList(boardId, column.id, 1))}>→</Button>
                    </div>
                    <form className="grid justify-items-start gap-2" key={column.name}
                      onSubmit={(event) => submitForm(event, run, (form) => saveBoardList(boardId, column.id, form))}>
                      <label className="grid w-full gap-1">Nombre <Input name="name" maxLength={80} defaultValue={column.name} required disabled={pending} /></label>
                      <Button type="submit" variant="secondary" size="sm" disabled={pending}>Renombrar</Button>
                    </form>
                    <Button variant="quiet" size="sm" className="text-destructive" disabled={pending} onClick={() => {
                      if (window.confirm("¿Borrar esta columna y todas sus tarjetas, incluidas las archivadas?")) {
                        run(() => deleteBoardList(boardId, column.id));
                      }
                    }}>Borrar columna</Button>
                  </details>
                )}
              </header>
              {columnCards.length === 0 ? (
                <p className="rounded-control border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">No hay tarjetas</p>
              ) : (
                <ul className="grid gap-2">
                  {columnCards.map((card) => (
                    <li key={card.id}>
                      <Dialog open={openedCard === card.id} onOpenChange={(open) => {
                        setMessage("");
                        setOpenedCard(open ? card.id : undefined);
                      }}>
                        <UiCard className={`relative grid gap-2 p-3 hover:border-primary/50 ${over === card.id && dragging ? "ring-2 ring-primary" : ""} ${dragging === card.id ? "opacity-60" : ""}`}
                          draggable={editCards && !pending}
                          onPointerDown={() => { dragged.current = false; }}
                          onDragStart={(event) => {
                            if (!editCards || pending) {
                              event.preventDefault();
                              return;
                            }
                            dragged.current = true;
                            event.dataTransfer.setData("text/plain", card.id);
                            event.dataTransfer.effectAllowed = "move";
                            setDragging(card.id);
                          }}
                          onDragEnd={() => { setDragging(undefined); setOver(undefined); }}
                          onDragOver={(event) => dragOver(event, card.id)}
                          onDrop={(event) => dropAt(event, column.id, card.id)}>
                          <DialogTrigger asChild>
                            <Button variant="quiet" className={`h-auto min-h-0 justify-start whitespace-normal p-0 text-left text-foreground after:absolute after:inset-0 hover:bg-transparent ${editCards && !pending ? "cursor-grab active:cursor-grabbing" : ""}`}
                              onClick={(event) => {
                                if (dragged.current && event.detail > 0) event.preventDefault();
                              }}>
                              {card.title}
                            </Button>
                          </DialogTrigger>
                          <CardLabels labels={card.labels} />
                          <CardSchedule card={card} today={today} />
                        </UiCard>
                        <CardDetail boardId={boardId} card={card} columns={columns} cards={cards} availableTasks={availableTasks}
                          editCards={editCards} today={today} pending={pending} run={run} message={message}
                          close={() => setOpenedCard(undefined)} />
                      </Dialog>
                    </li>
                  ))}
                </ul>
              )}
              {editCards && (
                <>
                  {dragging && <div className={`rounded-control border border-dashed px-3 py-2 text-sm ${over === column.id ? "border-primary bg-primary/10 text-primary" : "border-muted-foreground text-muted-foreground"}`}>Soltar al final</div>}
                  <details className="px-1 text-sm">
                    <summary className="cursor-pointer font-semibold text-primary">Añadir tarjeta</summary>
                    <form className="mt-2 grid justify-items-start gap-2"
                      onSubmit={(event) => submitForm(event, run, (form) => saveBoardCard(boardId, column.id, null, form), true)}>
                      <label className="grid w-full gap-1">Título <Input name="title" maxLength={200} required disabled={pending} /></label>
                      <Button type="submit" size="sm" disabled={pending}>Añadir tarjeta</Button>
                    </form>
                  </details>
                </>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
