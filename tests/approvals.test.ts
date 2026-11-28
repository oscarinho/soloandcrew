import { describe, expect, it } from "vitest";
import { decisionErrorMessage, diffPayload, parseDecision } from "@/lib/approvals/proposal";

describe("diffPayload", () => {
  it("compara before y after campo por campo", () => {
    const rows = diffPayload({
      before: { price: 100, title: "Igual" },
      after: { price: 120, title: "Igual" },
    });
    expect(rows).toEqual([
      { field: "price", before: "100", after: "120", changed: true },
      { field: "title", before: "Igual", after: "Igual", changed: false },
    ]);
  });

  it("trata un payload plano como valores nuevos", () => {
    expect(diffPayload({ title: "Nuevo copy" })).toEqual([
      { field: "title", before: "—", after: "Nuevo copy", changed: true },
    ]);
  });

  it("marca campos eliminados", () => {
    expect(diffPayload({ before: { x: "a" }, after: {} })).toEqual([
      { field: "x", before: "a", after: "—", changed: true },
    ]);
  });
});

describe("parseDecision", () => {
  const id = "00000000-0000-0000-0000-000000000101";
  it("acepta approve y reject", () => {
    expect(parseDecision(id, "approve")).toEqual({ proposalId: id, approve: true });
    expect(parseDecision(id, "reject")).toEqual({ proposalId: id, approve: false });
  });
  it("rechaza entradas inválidas", () => {
    expect(parseDecision("no-uuid", "approve")).toBeNull();
    expect(parseDecision(id, "maybe")).toBeNull();
    expect(parseDecision(null, "approve")).toBeNull();
  });
});

describe("decisionErrorMessage", () => {
  it("traduce falta de permiso (empleado sin delegación)", () => {
    expect(decisionErrorMessage({ code: "42501" })).toMatch(/permiso/);
  });
  it("no filtra el mensaje crudo de la base", () => {
    expect(decisionErrorMessage({ code: "XX000", message: "detalle interno" })).not.toMatch(/interno/);
  });
});
