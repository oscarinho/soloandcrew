import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  createClient: vi.fn(),
  rpc: vi.fn(),
  brands: vi.fn(),
  brandScope: vi.fn(),
  company: vi.fn(),
  insert: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: api.createClient }));
vi.mock("next/cache", () => ({ revalidatePath: api.revalidate }));

import { importPiecesFromJson } from "@/app/espacio/contenido/actions";

const workspace = "00000000-0000-0000-0000-000000000001";
const companyId = "00000000-0000-4000-8000-000000000002";
const brand = { id: "00000000-0000-0000-0000-000000000003", name: "Marca A", slug: "marca-a" };
const piece = { brand: brand.slug, title: "Artículo", body: "Texto", channel: "otro", status: "idea" };
const batch = (pieces: unknown[]) => JSON.stringify({ version: 1, pieces });

function asRole(role: string) {
  api.rpc.mockImplementation(async (fn, args) => ({ data: fn === "has_role" && args.roles[0] === role }));
}

beforeEach(() => {
  vi.resetAllMocks();
  asRole("owner");
  api.brands.mockResolvedValue({ data: [brand], error: null });
  api.brandScope.mockReturnValue({ in: api.brands });
  api.company.mockResolvedValue({ data: { id: companyId } });
  api.insert.mockReturnValue({ select: async () => ({ data: [{ id: "creada" }], error: null }) });
  api.createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "persona" } } }) },
    rpc: api.rpc,
    from: (table: string) => {
      switch (table) {
        case "workspace": return { select: () => ({ order: () => ({ limit: async () => ({ data: [{ id: workspace }] }) }) }) };
        case "profile": return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
        case "company": return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: api.company }) }) }) };
        case "brand_profile": return { select: () => ({ eq: api.brandScope }) };
        case "content_piece": return { insert: api.insert };
        default: throw new Error(`Tabla inesperada: ${table}`);
      }
    },
  });
});

describe("C6 importación en servidor", () => {
  it("revalida el JSON y la marca aunque se haya revisado antes", async () => {
    expect(await importPiecesFromJson(batch([piece]), "preview")).toMatchObject({
      stage: "preview", rows: [{ title: piece.title, brand: "Marca A (marca-a)", excerpt: piece.body }], skipped: [],
    });
    expect(api.insert).not.toHaveBeenCalled();

    api.brands.mockResolvedValueOnce({ data: [], error: null });
    expect(await importPiecesFromJson(batch([piece, { ...piece, status: "aprobado" }]), "confirm")).toMatchObject({
      stage: "saved", created: 0, skipped: [{ index: 0 }, { index: 1 }],
    });
    expect(api.insert).not.toHaveBeenCalled();
  });

  it("resuelve los slugs en el espacio activo e inserta solo los borradores válidos", async () => {
    expect(await importPiecesFromJson(batch([piece, { ...piece, brand: "otra" }, { ...piece, title: "" }]), "confirm"))
      .toMatchObject({ stage: "saved", created: 1, skipped: [
        { index: 1, error: expect.stringContaining("otra") }, { index: 2 },
      ] });
    expect(api.brandScope).toHaveBeenCalledWith("workspace_id", workspace);
    expect(api.brands).toHaveBeenCalledWith("slug", [brand.slug, "otra"]);
    expect(api.insert).toHaveBeenCalledExactlyOnceWith([{
      workspace_id: workspace, company_id: null, brand_profile_id: brand.id, status: "borrador",
      title: piece.title, body: piece.body, channel: "otro", planned_for: null, timezone: "America/Guayaquil",
    }]);
  });

  it("impide la vista previa y el guardado al viewer", async () => {
    asRole("viewer");
    for (const mode of ["preview", "confirm"] as const) {
      expect(await importPiecesFromJson(batch([piece]), mode)).toMatchObject({ stage: "error" });
    }
    expect(api.brands).not.toHaveBeenCalled();
    expect(api.insert).not.toHaveBeenCalled();
  });

  it("requiere una empresa visible para el contractor y conserva el alcance del guardado", async () => {
    asRole("contractor");
    api.company.mockResolvedValueOnce({ data: null });
    expect(await importPiecesFromJson(batch([piece]), "confirm", companyId)).toMatchObject({ stage: "error" });
    expect(api.insert).not.toHaveBeenCalled();
    expect(await importPiecesFromJson(batch([piece]), "confirm", companyId)).toMatchObject({ stage: "saved" });
    expect(api.insert).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ company_id: companyId })]);
  });
});
