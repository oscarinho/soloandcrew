// I1 — Parser CSV (lib/csv.ts): funciones puras.
import { describe, expect, it } from "vitest";
import { CSV_MAX_BYTES, CSV_MAX_ROWS, detectDelimiter, parseCsv } from "@/lib/csv";

function ok(input: string, limits?: Parameters<typeof parseCsv>[1]) {
  const r = parseCsv(input, limits);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe("parseCsv", () => {
  it("lee cabecera y filas simples con coma", () => {
    expect(ok("nombre,correo\nAna,ana@x.test\nBruno,bruno@x.test\n")).toEqual({
      delimiter: ",",
      headers: ["nombre", "correo"],
      rows: [
        ["Ana", "ana@x.test"],
        ["Bruno", "bruno@x.test"],
      ],
    });
  });

  it("comillas escapadas y separador dentro de comillas", () => {
    const t = ok('nombre,notas\n"Pérez, Ana","Dijo ""hola"" y se fue"\n');
    expect(t.rows).toEqual([["Pérez, Ana", 'Dijo "hola" y se fue']]);
  });

  it("salto de línea entre comillas (LF y CRLF)", () => {
    const t = ok('nombre,notas\r\nAna,"línea 1\r\nlínea 2"\r\nBruno,"a\nb"\r\n');
    expect(t.rows).toEqual([
      ["Ana", "línea 1\r\nlínea 2"],
      ["Bruno", "a\nb"],
    ]);
  });

  it("quita el BOM UTF-8", () => {
    const t = ok("﻿nombre,correo\nAna,ana@x.test");
    expect(t.headers).toEqual(["nombre", "correo"]);
    expect(t.rows).toEqual([["Ana", "ana@x.test"]]);
  });

  it("detecta el punto y coma como separador", () => {
    const t = ok("nombre;empresa;notas\nAna;Acme, S.A.;x\n");
    expect(t.delimiter).toBe(";");
    expect(t.rows).toEqual([["Ana", "Acme, S.A.", "x"]]);
  });

  it("la detección ignora lo que va entre comillas", () => {
    expect(detectDelimiter('"a;b;c",d\n')).toBe(",");
    expect(detectDelimiter('"a,b,c";d;e\n')).toBe(";");
  });

  it("rellena filas con columnas de menos y recorta las de más", () => {
    const t = ok("a,b,c\n1\n1,2,3,4\n");
    expect(t.rows).toEqual([
      ["1", "", ""],
      ["1", "2", "3"],
    ]);
  });

  it("ignora líneas vacías y la última sin salto", () => {
    expect(ok("a,b\n\n1,2\n\n3,4").rows).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("rechaza vacío, solo BOM y comillas sin cerrar", () => {
    expect(parseCsv("").ok).toBe(false);
    expect(parseCsv("﻿  \n").ok).toBe(false);
    expect(parseCsv('a,b\n"sin cerrar,1\n').ok).toBe(false);
  });

  it("límite de tamaño (1 MB por defecto)", () => {
    expect(CSV_MAX_BYTES).toBe(1024 * 1024);
    const big = "a\n" + "x".repeat(CSV_MAX_BYTES);
    const r = parseCsv(big);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/límite/);
    // Cuenta bytes, no caracteres: "é" ocupa 2.
    expect(parseCsv("a\né", { maxBytes: 4 }).ok).toBe(true);
    expect(parseCsv("a\néé", { maxBytes: 4 }).ok).toBe(false);
  });

  it("límite de filas (2000 por defecto, sin contar la cabecera)", () => {
    expect(CSV_MAX_ROWS).toBe(2000);
    const rows = (n: number) => "nombre\n" + Array.from({ length: n }, (_, i) => `P${i}`).join("\n");
    expect(parseCsv(rows(2000)).ok).toBe(true);
    const r = parseCsv(rows(2001));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/2000/);
    expect(parseCsv(rows(3), { maxRows: 2 }).ok).toBe(false);
  });
});
