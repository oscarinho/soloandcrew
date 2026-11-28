import { describe, expect, it } from "vitest";
import { positionBetween, renumber } from "@/lib/tableros/order";
import { boardLabels, boardText, isBoardDate } from "@/lib/tableros/validation";

describe("orden de tableros", () => {
  it("calcula posiciones para una columna vacía, extremos y huecos", () => {
    expect(positionBetween(null, null)).toBe(1000);
    expect(positionBetween(null, 1000)).toBe(0);
    expect(positionBetween(3000, null)).toBe(4000);
    expect(positionBetween(1000, 2000)).toBe(1500);
    expect(positionBetween(0, 0.000001)).toBe(0.0000005);
  });

  it("pide renumerar al agotarse el hueco y conserva el orden", () => {
    expect(positionBetween(0, 0.0000005)).toBeNull();
    expect(positionBetween(3, 3)).toBeNull();
    expect(positionBetween(1e12, null)).toBeNull();
    const input = [{ id: "z", position: 0 }, { id: "a", position: 0.0000005 }];
    expect(renumber(input)).toEqual([{ id: "z", position: 1000 }, { id: "a", position: 2000 }]);
    expect(input[0].position).toBe(0);
  });
});

describe("validación de tableros", () => {
  it.each([80, 120, 200])("acepta exactamente %d caracteres y rechaza texto vacío", (limit) => {
    expect(boardText(` ${"ñ".repeat(limit)} `, limit)).toBe("ñ".repeat(limit));
    expect(boardText("ñ".repeat(limit + 1), limit)).toBeNull();
    expect(boardText("  ", limit)).toBeNull();
  });

  it("normaliza etiquetas, elimina duplicados y limita longitud y cantidad", () => {
    expect(boardLabels(" Diseño, ÁGIL, diseño, , ")).toEqual(["diseño", "ágil"]);
    expect(boardLabels(Array.from({ length: 11 }, (_, i) => String(i)).join(","))).toBeNull();
    expect(boardLabels("a".repeat(31))).toBeNull();
  });

  it("acepta fechas de calendario válidas", () => {
    expect(isBoardDate("2024-02-29")).toBe(true);
    expect(isBoardDate("2023-02-29")).toBe(false);
    expect(isBoardDate("2024-01-01T10:00:00Z")).toBe(false);
    expect(isBoardDate("0000-01-01")).toBe(false);
  });
});
