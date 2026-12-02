import { validateMediaFile } from "@/lib/biblioteca/mime";

export const attachmentRoute = "/espacio/documentos/importar/adjuntos/";

const formats: Record<string, { mime: string; marker: string; offset?: number; prefix?: string }> = {
  png: { mime: "image/png", marker: "\x89PNG\r\n\x1a\n" },
  jpg: { mime: "image/jpeg", marker: "\xff\xd8\xff" },
  jpeg: { mime: "image/jpeg", marker: "\xff\xd8\xff" },
  webp: { mime: "image/webp", marker: "WEBP", offset: 8, prefix: "RIFF" },
  gif: { mime: "image/gif", marker: "GIF8" },
  wav: { mime: "audio/wav", marker: "WAVE", offset: 8, prefix: "RIFF" },
  ogg: { mime: "audio/ogg", marker: "OggS" },
  webm: { mime: "video/webm", marker: "\x1a\x45\xdf\xa3" },
  mp4: { mime: "video/mp4", marker: "ftyp", offset: 4 },
  m4a: { mime: "audio/mp4", marker: "ftyp", offset: 4 },
  mov: { mime: "video/quicktime", marker: "ftyp", offset: 4 },
  mp3: { mime: "audio/mpeg", marker: "ID3" },
};

export function attachmentType(path: string, bytes: Uint8Array) {
  const extension = path.split(".").at(-1)?.toLowerCase() ?? "";
  if (!Object.hasOwn(formats, extension)) return;
  const { marker, offset = 0, prefix, mime } = formats[extension];
  const matches = (signature: string, start: number) =>
    Array.from(signature).every((char, i) => bytes[start + i] === char.charCodeAt(0));
  const mpegFrame = extension === "mp3" && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if ((!matches(marker, offset) && !mpegFrame) || (prefix && !matches(prefix, 0))) return;
  if (validateMediaFile({ type: mime, size: bytes.length }).error) return;
  return mime;
}
