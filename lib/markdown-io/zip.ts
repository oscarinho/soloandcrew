import { Inflate } from "fflate";

const MiB = 1024 * 1024;
export const ZIP_MAX_BYTES = 50 * MiB;
export const ZIP_MAX_ENTRIES = 2000;
export const ZIP_MAX_ENTRY = 20 * MiB;
export const ZIP_MAX_TOTAL = 200 * MiB;

export function archivePath(path: string): string {
  const parts = path.replace(/\/$/, "").split("/");
  if (/^[a-z]:/i.test(path) || path.includes("\\") || /\p{Cc}/u.test(path) ||
    parts.some((part) => !part || part === "." || part === "..")) {
    throw new Error("El archivo contiene una ruta no permitida.");
  }
  return parts.join("/").normalize("NFC");
}

export function hiddenPath(path: string) {
  return path.split("/").some((part) => part.startsWith(".") || part === "__MACOSX");
}

function invalid(): never {
  throw new Error("El ZIP está dañado o usa un formato no admitido.");
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
  return byte;
});

function crcChunk(chunk: Uint8Array, crc: number) {
  for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return crc;
}

type Entry = { path: string; directory: boolean; start: number; packed: number; size: number; method: number; checksum: number };

export function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length > ZIP_MAX_BYTES) throw new Error("El ZIP admite hasta 50 MiB.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  const decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < Math.max(0, bytes.length - 65557)) invalid();

  const count = u16(end + 10);
  if (count > ZIP_MAX_ENTRIES) throw new Error("El ZIP admite hasta 2 000 entradas.");
  const central = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || central + u32(end + 12) !== end) invalid();
  let cursor = central;
  let total = 0;
  const entries: Entry[] = [];
  const names = new Set<string>();
  const ranges: { from: number; to: number }[] = [];
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) invalid();
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const checksum = u32(cursor + 16);
    const packed = u32(cursor + 20);
    const size = u32(cursor + 24);
    const length = u16(cursor + 28);
    const nameAt = cursor + 46;
    const offset = u32(cursor + 42);
    const next = nameAt + length + u16(cursor + 30) + u16(cursor + 32);
    if (next > end || u16(cursor + 34) || (flags & ~0x080e) || (method !== 0 && method !== 8)) invalid();
    const name = decode.decode(bytes.subarray(nameAt, nameAt + length));
    const path = archivePath(name);
    const directory = name.endsWith("/");
    if (directory && size) invalid();
    if (names.has(path)) throw new Error("El ZIP contiene rutas duplicadas.");
    names.add(path);
    total += size;
    if (size > ZIP_MAX_ENTRY || total > ZIP_MAX_TOTAL || size > packed * 100) {
      throw new Error("El ZIP supera el límite de tamaño o de compresión (100:1).");
    }
    if (offset + 30 > central || u32(offset) !== 0x04034b50 ||
      u16(offset + 6) !== flags || u16(offset + 8) !== method || u16(offset + 26) !== length) invalid();
    if (!(flags & 8) && (u32(offset + 14) !== checksum ||
      u32(offset + 18) !== packed || u32(offset + 22) !== size)) invalid();
    const localName = offset + 30;
    const start = localName + length + u16(offset + 28);
    if (start + packed > central ||
      !bytes.subarray(nameAt, nameAt + length).every((byte, at) => byte === bytes[localName + at])) invalid();
    ranges.push({ from: offset, to: start + packed });
    entries.push({ path, directory, start, packed, size, method, checksum });
    cursor = next;
  }
  if (cursor !== end) invalid();
  ranges.sort((a, b) => a.from - b.from);
  if (ranges.some((range, i) => i > 0 && range.from < ranges[i - 1].to)) invalid();

  const files = new Map<string, Uint8Array>();
  for (const { path, directory, start, packed, size, method, checksum } of entries) {
    const keep = !hiddenPath(path);
    const name = directory ? path + "/" : path;
    const data = bytes.subarray(start, start + packed);
    if (method === 0) {
      if (packed !== size || ((crcChunk(data, -1) ^ -1) >>> 0) !== checksum) invalid();
      if (keep) files.set(name, data);
      continue;
    }
    if (!packed) invalid();
    const output = keep ? new Uint8Array(size) : undefined;
    let written = 0;
    let crc = -1;
    const inflate = new Inflate((chunk) => {
      if (written + chunk.length > size) invalid();
      crc = crcChunk(chunk, crc);
      output?.set(chunk, written);
      written += chunk.length;
    });
    // Acota la expansión por llamada, incluso si el tamaño declarado es falso.
    for (let at = 0; at < packed; at += 1024) {
      inflate.push(data.subarray(at, at + 1024), at + 1024 >= packed);
    }
    if (written !== size || ((crc ^ -1) >>> 0) !== checksum) invalid();
    if (output) files.set(name, output);
  }
  return files;
}
