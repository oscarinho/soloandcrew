"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { moduleLink } from "@/lib/modules/tableros";
import { boardContext } from "@/lib/tableros/context";
import { positionBetween } from "@/lib/tableros/order";
import { boardCardFields, boardText, isBoardId } from "@/lib/tableros/validation";

const denied = "No tienes permiso para hacer este cambio.";
type Result = { error?: string };

function refresh(board: string) {
  revalidatePath(moduleLink.href);
  revalidatePath(`${moduleLink.href}/${board}`);
}

export async function createBoard(_state: Result, form: FormData): Promise<Result> {
  const context = await boardContext();
  const name = boardText(form.get("name"), 120);
  if (!context?.manage) return { error: denied };
  if (!name) return { error: "Escribe un nombre de hasta 120 caracteres." };
  const { data, error } = await context.supabase.from("board").insert({ workspace_id: context.workspaceId, name })
    .select("id").single();
  if (error) return { error: "No se pudo crear el tablero." };
  refresh(data.id);
  redirect(`${moduleLink.href}/${data.id}`);
}

export async function setBoardArchived(board: string, archived: boolean): Promise<Result> {
  const context = await boardContext();
  if (!context?.manage || !isBoardId(board) || typeof archived !== "boolean") return { error: denied };
  const { data, error } = await context.supabase.from("board").update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("workspace_id", context.workspaceId).eq("id", board).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo cambiar el estado del tablero." };
  refresh(board);
  return {};
}

export async function saveBoardList(board: string, list: string | null, form: FormData): Promise<Result> {
  const context = await boardContext();
  if (!context?.manage || !isBoardId(board) || (list !== null && !isBoardId(list))) return { error: denied };
  const name = boardText(form.get("name"), 80);
  if (!name) return { error: "Escribe un nombre de hasta 80 caracteres." };
  const { supabase, workspaceId } = context;

  if (list) {
    const { data, error } = await supabase.from("board_list").update({ name })
      .eq("workspace_id", workspaceId).eq("board_id", board).eq("id", list).select("id").maybeSingle();
    if (error || !data) return { error: "No se pudo cambiar el nombre de la columna." };
  } else {
    const { data, error } = await supabase.from("board_list").select("position")
      .eq("workspace_id", workspaceId).eq("board_id", board).order("position", { ascending: false }).limit(1).maybeSingle();
    const position = positionBetween(data?.position ?? null, null);
    if (error || position === null) return { error: "No se pudo calcular el orden de la columna." };
    const { error: insertError } = await supabase.from("board_list").insert({ workspace_id: workspaceId, board_id: board, name, position });
    if (insertError) return { error: "No se pudo crear la columna." };
  }
  refresh(board);
  return {};
}

export async function deleteBoardList(board: string, list: string): Promise<Result> {
  const context = await boardContext();
  if (!context?.manage || !isBoardId(board) || !isBoardId(list)) return { error: denied };
  const { data, error } = await context.supabase.from("board_list").delete().eq("workspace_id", context.workspaceId)
    .eq("board_id", board).eq("id", list).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo borrar la columna." };
  refresh(board);
  return {};
}

export async function shiftBoardList(board: string, list: string, direction: number): Promise<Result> {
  const context = await boardContext();
  if (!context?.manage || !isBoardId(board) || !isBoardId(list) || ![-1, 1].includes(direction)) return { error: denied };
  const { data, error } = await context.supabase.rpc("board_shift_list", { p_board: board, p_list: list, p_direction: direction });
  if (error || !data) return { error: "La posición de la columna cambió. Recarga el tablero." };
  refresh(board);
  return {};
}

export async function saveBoardCard(board: string, list: string, card: string | null, form: FormData): Promise<Result> {
  const context = await boardContext();
  if (!context?.editCards || !isBoardId(board) || !isBoardId(list) || (card !== null && !isBoardId(card))) return { error: denied };
  const fields = boardCardFields(form);
  if (!fields) return { error: "Revisa el título, la fecha y las etiquetas (hasta 10 de 30 caracteres)." };
  const { supabase, workspaceId } = context;
  if (card) {
    const { due_on, ...details } = fields;
    const hasDue = form.has("due");
    const update = supabase.from("board_card").update(hasDue ? { ...details, due_on } : details).eq("workspace_id", workspaceId)
      .eq("board_id", board).eq("id", card).is("archived_at", null);
    if (hasDue) update.is("task_id", null);
    const { data, error } = await update.select("id").maybeSingle();
    if (error || !data) return { error: "No se pudo editar la tarjeta." };
  } else {
    const { data, error } = await supabase.from("board_card").select("position").eq("workspace_id", workspaceId)
      .eq("board_id", board).eq("list_id", list).is("archived_at", null).order("position", { ascending: false }).limit(1).maybeSingle();
    const position = positionBetween(data?.position ?? null, null);
    if (error || position === null) return { error: "No se pudo calcular el orden de la tarjeta." };
    const { error: insertError } = await supabase.from("board_card").insert({
      ...fields, workspace_id: workspaceId, board_id: board, list_id: list, position,
    });
    if (insertError) return { error: "No se pudo crear la tarjeta." };
  }
  refresh(board);
  return {};
}

export async function moveBoardCard(board: string, card: string, list: string, before?: string): Promise<Result> {
  const context = await boardContext();
  if (!context?.editCards || ![board, card, list].every(isBoardId) || (before !== undefined && !isBoardId(before))) return { error: denied };
  if (before === card) return {};
  const { data, error } = await context.supabase.rpc("board_place_card", {
    p_board: board, p_card: card, p_list: list, p_before: before,
  });
  if (error || !data) return { error: "El tablero cambió o el destino no está disponible. Recarga e inténtalo de nuevo." };
  refresh(board);
  return {};
}

export async function archiveBoardCard(board: string, card: string): Promise<Result> {
  const context = await boardContext();
  if (!context?.editCards || !isBoardId(board) || !isBoardId(card)) return { error: denied };
  const { data, error } = await context.supabase.from("board_card").update({ archived_at: new Date().toISOString() })
    .eq("workspace_id", context.workspaceId).eq("board_id", board).eq("id", card).is("archived_at", null).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo archivar la tarjeta." };
  refresh(board);
  return {};
}

type TaskChange = { kind: "create" | "unlink" } | { kind: "link"; task: string };

export async function changeBoardCardTask(board: string, card: string, change: TaskChange): Promise<Result> {
  const context = await boardContext();
  if (!context?.editCards || ![board, card].every(isBoardId) ||
    !change || !["create", "link", "unlink"].includes(change.kind)) return { error: denied };
  if (change.kind === "link" && !isBoardId(change.task)) return { error: "Elige una tarea." };
  const { supabase, workspaceId } = context;
  const { data: target, error: cardError } = await supabase.from("board_card").select("id")
    .eq("board_id", board).eq("workspace_id", workspaceId).eq("id", card).is("archived_at", null).maybeSingle();
  if (cardError || !target) return { error: denied };

  const { error } = change.kind === "link"
    ? await supabase.rpc("board_card_link_task", { p_card: card, p_task: change.task })
    : change.kind === "create"
      ? await supabase.rpc("board_card_create_task", { p_card: card })
      : await supabase.rpc("board_card_unlink_task", { p_card: card });

  if (error?.code === "42501") {
    return { error: change.kind === "create" ? "No tienes permiso para crear una tarea desde esta tarjeta." : "La tarjeta o la tarea no están disponibles." };
  }
  if (error?.code === "23505") return { error: "Esta tarea ya está enlazada con otra tarjeta." };
  if (error?.code === "55000") return { error: "La tarjeta ya tiene una tarea enlazada." };
  if (error) return { error: "No se pudo cambiar el enlace de la tarea." };

  refresh(board);
  if (change.kind === "create") {
    revalidatePath("/espacio");
    revalidatePath("/espacio/tareas");
  }
  return {};
}
