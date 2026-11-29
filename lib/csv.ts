// I1 — Parser CSV propio (RFC 4180), sin dependencias. Función pura.
// Admite comillas dobles (con "" como comilla escapada), comas, separadores y
// saltos de línea dentro de comillas, BOM UTF-8, finales CRLF o LF, y detecta
// si el separador es "," o ";" mirando la primera línea fuera de comillas.

export const CSV_MAX_BYTES = 1024 * 1024; // 1 MB
export const CSV_MAX_ROWS = 2000; // filas de datos, sin contar la cabecera

export type CsvDelimiter = "," | ";";

export type CsvTable = {
  delimiter: CsvDelimiter;
  headers: string[];
  // Cada fila tiene exactamente headers.length celdas: las cortas se rellenan
  // con "" y las celdas sobrantes se descartan.
  rows: string[][];
};

export type CsvResult = { ok: true; value: CsvTable } | { ok: false; error: string };

export type CsvLimits = { maxBytes?: number; maxRows?: number };

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

// Cuenta "," y ";" en la primera línea lógica (sin contar lo que va entre comillas).
export function detectDelimiter(text: string): CsvDelimiter {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === "\n" || ch === "\r") break;
      if (ch === ",") commas++;
      else if (ch === ";") semicolons++;
    }
  }
  return semicolons > commas ? ";" : ",";
}

// Divide el texto en filas de celdas. No aplica límites ni cabeceras.
export function tokenize(text: string, delimiter: CsvDelimiter): { rows: string[][]; error?: string } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let i = 0;

  const endRow = () => {
    row.push(cell);
    cell = "";
    // Una línea vacía (una sola celda vacía) no es una fila.
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      // Comilla al inicio de la celda: abre. En medio de una celda se toma literal.
      if (cell === "") inQuotes = true;
      else cell += ch;
      i++;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
      i++;
    } else if (ch === "\r") {
      endRow();
      i += text[i + 1] === "\n" ? 2 : 1;
    } else if (ch === "\n") {
      endRow();
      i++;
    } else {
      cell += ch;
      i++;
    }
  }
  if (inQuotes) return { rows, error: "El archivo tiene comillas sin cerrar." };
  if (cell !== "" || row.length > 0) endRow();
  return { rows };
}

export function parseCsv(input: string, limits: CsvLimits = {}): CsvResult {
  const maxBytes = limits.maxBytes ?? CSV_MAX_BYTES;
  const maxRows = limits.maxRows ?? CSV_MAX_ROWS;

  if (byteLength(input) > maxBytes) {
    return { ok: false, error: `El archivo supera el límite de ${Math.round(maxBytes / 1024)} KB.` };
  }
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  if (!text.trim()) return { ok: false, error: "El archivo está vacío." };

  const delimiter = detectDelimiter(text);
  const { rows, error } = tokenize(text, delimiter);
  if (error) return { ok: false, error };
  if (rows.length === 0) return { ok: false, error: "El archivo está vacío." };

  const headers = rows[0].map((h) => h.trim());
  if (headers.every((h) => !h)) return { ok: false, error: "La primera fila debe tener los nombres de las columnas." };
  const data = rows.slice(1);
  if (data.length > maxRows) {
    return { ok: false, error: `El archivo tiene ${data.length} filas; el máximo es ${maxRows}.` };
  }

  const width = headers.length;
  const normalized = data.map((r) => {
    if (r.length === width) return r;
    if (r.length > width) return r.slice(0, width);
    return [...r, ...Array<string>(width - r.length).fill("")];
  });

  return { ok: true, value: { delimiter, headers, rows: normalized } };
}
