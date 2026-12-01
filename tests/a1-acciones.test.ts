import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  createClient: vi.fn(),
  taskInsert: vi.fn(),
  pieceInsert: vi.fn(),
  pieceSingle: vi.fn(),
  rpc: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: api.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: api.revalidate }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(`Redirect: ${path}`); },
}));

import { importPieceFromAi } from "@/app/espacio/contenido/actions";
import { importStep, prepareContactsFromAi } from "@/app/espacio/personas/importar/actions";
import { importTasksFromAi } from "@/app/espacio/tareas/actions";
import { prepareInteraction } from "@/components/byoai/interaction-action";

const workspace = "00000000-0000-0000-0000-000000000001";
const piece = "00000000-0000-0000-0000-000000000002";
const csv = ["titulo,fecha,notas,valor", "Una,2026-02-28,,vende", "Inválida,2026-02-30,,", "Dos,,Notas,mantiene"].join("\n");

beforeEach(() => {
  vi.resetAllMocks();
  api.taskInsert.mockResolvedValue({ error: null });
  api.pieceSingle.mockResolvedValue({ data: { id: piece }, error: null });
  api.pieceInsert.mockReturnValue({ select: () => ({ single: api.pieceSingle }) });
  api.rpc.mockImplementation(async (name: string, args: { roles?: string[] }) => {
    if (name === "has_role") return { data: args.roles?.[0] === "owner" };
    throw new Error("RPC inesperada en una vista previa");
  });
  api.createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "usuario" } } }) },
    from: (table: string) => {
      switch (table) {
        case "workspace": return { select: () => ({ order: () => ({
          limit: async () => ({ data: [{ id: workspace }] }),
        }) }) };
        case "profile": return { select: () => ({ eq: () => ({
          maybeSingle: async () => ({ data: { timezone: "America/Guayaquil" } }),
        }) }) };
        case "task": return { insert: api.taskInsert };
        case "content_piece": return { insert: api.pieceInsert };
        default: throw new Error(`Tabla inesperada: ${table}`);
      }
    },
    rpc: api.rpc,
  });
});

describe("A1 acciones de copiar y pegar", () => {
  it("revalida en confirmación aunque antes hubiera una vista previa válida", async () => {
    expect(await importTasksFromAi(csv, "preview")).toMatchObject({ stage: "preview", data: {
      rows: [{ title: "Una" }, { title: "Dos" }], skipped: [{ line: 3 }],
    } });
    expect(await importTasksFromAi("titulo,fecha,notas,valor\nTarea,2026-02-30,,", "confirm"))
      .toMatchObject({ stage: "error" });
    expect(api.taskInsert).not.toHaveBeenCalled();
  });

  it("hace un solo insert con tareas válidas y muestra las omitidas", async () => {
    expect(await importTasksFromAi(csv, "confirm"))
      .toMatchObject({ stage: "done", message: "2 tareas creadas, 1 omitidas", data: { skipped: [{ line: 3 }] } });
    expect(api.taskInsert).toHaveBeenCalledExactlyOnceWith([
      { workspace_id: workspace, title: "Una", due_on: "2026-02-28", notes: null, value_tag: "vende", status: "pendiente" },
      { workspace_id: workspace, title: "Dos", due_on: null, notes: "Notas", value_tag: "mantiene", status: "pendiente" },
    ]);
  });

  it("traduce el rechazo de RLS sin devolver el mensaje ni los detalles internos", async () => {
    api.taskInsert.mockResolvedValue({ error: { code: "42501", message: "detalle interno", hint: "pista interna" } });
    expect(await importTasksFromAi(csv, "confirm")).toEqual({ stage: "error", error: "No tienes permiso para crear estas tareas." });
  });

  it("reutiliza el guardado de Contenido como idea y revalida el Markdown", async () => {
    const markdown = "# Idea inicial\n\n<script>texto</script>";
    expect(await importPieceFromAi(markdown, "preview", "linkedin")).toEqual({
      stage: "preview", data: { title: "Idea inicial", body: "<script>texto</script>" },
    });
    expect(await importPieceFromAi("Sin título", "confirm", "linkedin")).toMatchObject({ stage: "error" });
    expect(api.pieceInsert).not.toHaveBeenCalled();
    await expect(importPieceFromAi(markdown, "confirm", "linkedin")).rejects.toThrow("ok=guardada");
    expect(api.pieceInsert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      workspace_id: workspace, title: "Idea inicial", body: "<script>texto</script>", status: "idea", channel: "linkedin",
    }));
  });

  it("lleva CSV pegado y CSV de la IA al mapeo existente sin importar aún", async () => {
    const text = "nombre,correo\nPersona,persona@example.test";
    const form = new FormData();
    form.set("intent", "paste");
    form.set("csv", text);
    const mapping = { step: "map", csv: text, mapping: { full_name: 0, email: 1 } };
    expect(await importStep({ step: "upload" }, form)).toMatchObject(mapping);
    const fenced = "```csv\n" + text + "\n```";
    expect(await prepareContactsFromAi(fenced, "preview")).toMatchObject({ stage: "preview", data: mapping });
    expect(await prepareContactsFromAi("   ", "confirm")).toMatchObject({ stage: "error" });
    expect(await prepareContactsFromAi(fenced, "confirm")).toMatchObject({ stage: "done", data: mapping });
    expect(api.rpc.mock.calls.every(([name]) => name === "has_role")).toBe(true);
  });

  it("valida de nuevo el relleno de la conversación y no escribe en la base", async () => {
    const draft = JSON.stringify({ summary: "<script>texto</script>", next_step: "Llamar" });
    expect(await prepareInteraction(draft, "preview")).toMatchObject({ stage: "preview" });
    expect(await prepareInteraction("{}", "confirm")).toMatchObject({ stage: "error" });
    expect(await prepareInteraction(draft, "confirm")).toMatchObject({ stage: "done", data: { next_step: "Llamar" } });
    expect(api.rpc).not.toHaveBeenCalled();
    expect(api.revalidate).not.toHaveBeenCalled();
  });
});
