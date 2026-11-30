import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateDraft, useDraft } from "@/app/espacio/contenido/actions";

const { from, rpc, getUser, getClaims } = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), getUser: vi.fn(), getClaims: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from, rpc, auth: { getUser, getClaims } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";
const PIECE_ID = "00000000-0000-4000-8000-000000000002";
const UPDATED_AT = "2026-11-30T18:00:00Z";

function query(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
    update: vi.fn().mockReturnThis(),
  };
}

let piece: ReturnType<typeof query>;
let membership: ReturnType<typeof query>;
let brand: ReturnType<typeof query>;

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "persona" } } });
  getClaims.mockResolvedValue({ data: { claims: {} } });
  membership = query({ role: "owner" });
  piece = query({ title: "Una idea", channel: "linkedin", status: "idea", body: "Texto inicial", updated_at: UPDATED_AT });
  brand = query({ voice: "Tono cercano", voice_examples: [], avoid: [] });
  const tables = {
    workspace: query({ id: WORKSPACE_ID }),
    membership,
    content_piece: piece,
    brand_kit_version: brand,
  };
  from.mockImplementation((table: keyof typeof tables) => tables[table]);
});

describe("generateDraft", () => {
  it("genera un borrador de la pieza con la última voz aprobada y solo devuelve el texto limpio", async () => {
    membership.maybeSingle.mockResolvedValue({ data: { role: "employee" } });
    rpc.mockResolvedValue({ data: { text: '  "Una propuesta"  ', metadata: "detalle interno" } });
    await expect(generateDraft(PIECE_ID, "anthropic", " modelo ", "Añade un saludo")).resolves.toEqual({ text: "Una propuesta" });
    expect(rpc).toHaveBeenCalledWith("gen_complete_text", {
      p_workspace: WORKSPACE_ID,
      p_provider: "anthropic",
      p_model: "modelo",
      p_prompt: expect.stringContaining("Añade un saludo"),
    });
    expect(rpc.mock.calls[0][1].p_prompt).toContain("Tono cercano");
    expect(brand.eq).toHaveBeenCalledWith("status", "aprobada");
    expect(brand.order).toHaveBeenCalledWith("version", { ascending: false });
    expect(piece.update).not.toHaveBeenCalled();
    expect(from.mock.calls.map(([table]) => table)).not.toContain("gen_output");
  });

  it.each([
    ["credential_missing", "Primero guarda una API key en Generación."],
    ["invalid_request", "Revisa el modelo, el prompt y el tamaño de la solicitud."],
    ["provider_rejected", "El proveedor rechazó la solicitud. Revisa la clave, los créditos y el modelo."],
    ["invalid_response", "El proveedor devolvió un formato no compatible."],
    ["unsupported_kind", "Este proveedor solo genera texto."],
    ["unsupported_provider", "Este proveedor aún no está disponible."],
    ["provider_unavailable", "El proveedor no está disponible. Vuelve a intentarlo."],
    ["detalle inesperado", "El proveedor no está disponible. Vuelve a intentarlo."],
  ])("traduce %s sin devolver datos del proveedor", async (code, error) => {
    rpc.mockResolvedValue({ data: { error: code, text: "detalle interno" } });
    await expect(generateDraft(PIECE_ID, "google", "modelo", "")).resolves.toEqual({ error });
  });

  it("oculta el detalle de los errores de base de datos", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "detalle interno" } });
    await expect(generateDraft(PIECE_ID, "google", "modelo", "")).resolves.toEqual({
      error: "Tu sesión no tiene permiso para generar borradores.",
    });
  });

  it.each(["viewer", "contractor"])("rechaza al rol %s en ambas acciones", async (role) => {
    membership.maybeSingle.mockResolvedValue({ data: { role } });
    await expect(generateDraft(PIECE_ID, "google", "modelo", "")).resolves.toHaveProperty("error");
    await expect(useDraft(PIECE_ID, "Texto", "replace")).resolves.toHaveProperty("error");
    expect(rpc).not.toHaveBeenCalled();
    expect(piece.update).not.toHaveBeenCalled();
  });
});

describe("useDraft", () => {
  it("reemplaza el texto y pasa una idea a borrador", async () => {
    await expect(useDraft(PIECE_ID, "Propuesta", "replace")).resolves.toEqual({ ok: true });
    expect(piece.update).toHaveBeenCalledWith({ body: "Propuesta", status: "borrador" });
    expect(piece.eq).toHaveBeenCalledWith("workspace_id", WORKSPACE_ID);
    expect(piece.eq).toHaveBeenCalledWith("updated_at", UPDATED_AT);
  });

  it.each(["revision", "aprobado"])("añade al final sin enviar un estado para %s", async (status) => {
    piece.maybeSingle.mockResolvedValueOnce({ data: { body: "Texto inicial", status, updated_at: UPDATED_AT } });
    await expect(useDraft(PIECE_ID, "Propuesta", "append")).resolves.toEqual({ ok: true });
    expect(piece.update).toHaveBeenCalledWith({ body: "Texto inicial\n\nPropuesta" });
  });

  it("rechaza un anexo que supera el límite sin recortar el texto guardado", async () => {
    piece.maybeSingle.mockResolvedValueOnce({ data: { body: "x".repeat(20000), status: "borrador", updated_at: UPDATED_AT } });
    await expect(useDraft(PIECE_ID, "Propuesta", "append")).resolves.toEqual({ error: "El texto admite hasta 20000 caracteres." });
    expect(piece.update).not.toHaveBeenCalled();
  });

  it("reporta el conflicto si la pieza cambió antes de escribir", async () => {
    piece.maybeSingle.mockResolvedValueOnce({ data: { body: "Texto", status: "idea", updated_at: UPDATED_AT } })
      .mockResolvedValueOnce({ data: null });
    await expect(useDraft(PIECE_ID, "Propuesta", "replace")).resolves.toHaveProperty("error");
    expect(piece.eq).toHaveBeenCalledWith("status", "idea");
  });

  it("protege las piezas publicadas", async () => {
    piece.maybeSingle.mockResolvedValueOnce({ data: { status: "publicado" } });
    await expect(useDraft(PIECE_ID, "Propuesta", "replace")).resolves.toHaveProperty("error");
    expect(piece.update).not.toHaveBeenCalled();
  });
});
