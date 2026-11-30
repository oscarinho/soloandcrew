"use client";

import Link from "next/link";
import { useState, useTransition, type DragEvent, type FormEvent } from "react";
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
    <details>
      <summary>Mover a…</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        move(destination, anchor || undefined);
      }}>
        <label>Columna{" "}
          <select value={destination} onChange={(event) => { setDestination(event.target.value); setAnchor(""); }} disabled={pending}>
            {columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}
          </select>
        </label>
        <label>Posición{" "}
          <select value={anchor} onChange={(event) => setAnchor(event.target.value)} disabled={pending}>
            <option value="">Al final</option>
            {targets.map((target) => <option key={target.id} value={target.id}>Antes de {target.title}</option>)}
          </select>
        </label>
        <button disabled={pending}>Mover tarjeta</button>
      </form>
    </details>
  );
}

function CardSchedule({ card, today }: { card: Card; today: string }) {
  const badge = cardTaskBadge(card.task);
  const due = effectiveDue(card, card.task);
  const overdue = Boolean(due && due < today && card.task?.status !== "hecho");

  return (
    <>
      {card.task_id && (
        <p className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-xs ${badgeTone[badge.tone]}`}>{badge.label}</span>
          <Link href="/espacio/tareas">Ver en Tareas</Link>
        </p>
      )}
      {due && (
        <p style={overdue ? { color: "#a52720" } : undefined}>
          <time dateTime={due}>{due.split("-").reverse().join("/")}</time>
          {overdue && " · Vencida"}
        </p>
      )}
    </>
  );
}

export function Kanban({ boardId, archived, columns, cards, availableTasks, manage, editCards, today }: {
  boardId: string; archived: boolean; columns: Column[]; cards: Card[]; availableTasks: TaskOption[];
  manage: boolean; editCards: boolean; today: string;
}) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState<string>();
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
      {archived && <p>Tablero archivado.</p>}
      {manage && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem" }}>
          <form onSubmit={(event) => submitForm(event, run, (form) => saveBoardList(boardId, null, form), true)}>
            <label>Nombre de columna <input name="name" maxLength={80} required disabled={pending} /></label>{" "}
            <button disabled={pending}>Añadir columna</button>
          </form>
          <button type="button" disabled={pending} onClick={() => run(() => setBoardArchived(boardId, !archived))}>
            {archived ? "Desarchivar tablero" : "Archivar tablero"}
          </button>
        </div>
      )}
      <p role="status">{pending ? "Guardando…" : message}</p>
      <div style={{ display: "flex", overflowX: "auto", gap: "1rem", paddingBottom: "1rem", alignItems: "start" }}>
        {columns.map((column, index) => (
          <section key={column.id} style={{ flex: "0 0 min(19rem, 85vw)", border: "1px solid #ddd", padding: "0.8rem", overflowWrap: "anywhere" }}>
            <h2>{column.name}</h2>
            {manage && (
              <details>
                <summary>Opciones de columna</summary>
                <button type="button" aria-label={`Mover ${column.name} a la izquierda`} disabled={pending || index === 0}
                  onClick={() => run(() => shiftBoardList(boardId, column.id, -1))}>←</button>{" "}
                <button type="button" aria-label={`Mover ${column.name} a la derecha`} disabled={pending || index === columns.length - 1}
                  onClick={() => run(() => shiftBoardList(boardId, column.id, 1))}>→</button>
                <form key={column.name} onSubmit={(event) => submitForm(event, run, (form) => saveBoardList(boardId, column.id, form))}>
                  <label>Nombre <input name="name" maxLength={80} defaultValue={column.name} required disabled={pending} /></label>{" "}
                  <button disabled={pending}>Renombrar</button>
                </form>
                <button type="button" disabled={pending} onClick={() => {
                  if (window.confirm("¿Borrar esta columna y todas sus tarjetas, incluidas las archivadas?")) {
                    run(() => deleteBoardList(boardId, column.id));
                  }
                }}>Borrar columna</button>
              </details>
            )}
            <ul style={{ listStyle: "none", padding: 0 }}>
              {cards.filter((card) => card.list_id === column.id).map((card) => (
                <li key={card.id} style={{
                  border: "1px solid #ddd", borderTop: over === card.id ? "3px solid #375cc5" : "1px solid #ddd",
                  opacity: dragging === card.id ? 0.6 : 1, padding: "0.5rem", margin: "0.5rem 0",
                }}
                onDragOver={(event) => dragOver(event, card.id)}
                onDrop={(event) => dropAt(event, column.id, card.id)}
                >
                  <strong draggable={editCards && !pending}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", card.id);
                      event.dataTransfer.effectAllowed = "move";
                      setDragging(card.id);
                    }}
                    onDragEnd={() => { setDragging(undefined); setOver(undefined); }}
                    style={editCards ? { cursor: "grab" } : undefined}
                  >{card.title}</strong>
                  {card.description && <p style={{ whiteSpace: "pre-wrap" }}>{card.description}</p>}
                  <CardSchedule card={card} today={today} />
                  {card.labels.length > 0 && <p>{card.labels.join(" · ")}</p>}
                  {editCards && (
                    <>
                      <MoveMenu key={card.list_id} card={card} columns={columns} cards={cards} pending={pending}
                        move={(column, before) => run(() => moveBoardCard(boardId, card.id, column, before))} />
                      <details>
                        <summary>Editar tarjeta</summary>
                        <form key={JSON.stringify(card)}
                          onSubmit={(event) => submitForm(event, run, (form) => saveBoardCard(boardId, column.id, card.id, form))}>
                          <fieldset disabled={pending} style={{ display: "grid", gap: "0.5rem" }}>
                            <label>Título <input name="title" defaultValue={card.title} maxLength={200} required /></label>
                            <label>Descripción <textarea name="description" defaultValue={card.description ?? ""} /></label>
                            {!card.task_id && <label>Fecha límite <input type="date" name="due" defaultValue={card.due_on ?? ""} /></label>}
                            <label>Etiquetas separadas por comas <input name="labels" defaultValue={card.labels.join(", ")} /></label>
                            <button>Guardar tarjeta</button>
                          </fieldset>
                        </form>
                        {card.task_id ? (
                          <button type="button" disabled={pending}
                            onClick={() => run(() => changeBoardCardTask(boardId, card.id, { kind: "unlink" }))}>Quitar enlace</button>
                        ) : (
                          <>
                            <button type="button" disabled={pending}
                              onClick={() => run(() => changeBoardCardTask(boardId, card.id, { kind: "create" }))}>Crear tarea</button>
                            <form onSubmit={(event) => submitForm(event, run, (form) =>
                              changeBoardCardTask(boardId, card.id, { kind: "link", task: String(form.get("task") ?? "") }))}>
                              <label>Enlazar con tarea…{" "}
                                <select name="task" defaultValue="" required disabled={pending || availableTasks.length === 0}>
                                  <option value="">{availableTasks.length ? "Elige una tarea" : "Sin tareas pendientes disponibles"}</option>
                                  {availableTasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
                                </select>
                              </label>{" "}
                              <button disabled={pending || availableTasks.length === 0}>Enlazar</button>
                            </form>
                          </>
                        )}
                      </details>
                      <button type="button" disabled={pending}
                        onClick={() => run(() => archiveBoardCard(boardId, card.id))}>Archivar tarjeta</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {editCards && (
              <>
                {dragging && <div onDragOver={(event) => dragOver(event, column.id)} onDrop={(event) => dropAt(event, column.id)}
                  style={{ padding: "0.7rem", border: `1px dashed ${over === column.id ? "#375cc5" : "#999"}` }}>Soltar al final</div>}
                <form onSubmit={(event) => submitForm(event, run, (form) => saveBoardCard(boardId, column.id, null, form), true)}>
                  <label>Título <input name="title" maxLength={200} required disabled={pending} /></label>{" "}
                  <button disabled={pending}>Añadir tarjeta</button>
                </form>
              </>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
