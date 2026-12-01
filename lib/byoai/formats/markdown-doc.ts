import type { Validation } from "@/lib/profile";

// A2 (y L1, Importar Markdown): limpieza de Markdown que viene de fuera.
export const MARKDOWN_DOC_MAX = 100_000;

export type CleanMarkdown = { markdown: string; warnings: string[] };

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// Una URL es segura si es http(s) o relativa (sin esquema). Se ignoran espacios y
// caracteres de control, que los navegadores descartan dentro de una URL.
function safeUrl(url: string): boolean {
  const compact = url.replace(/[\u0000- \u007f-\u009f]/g, "");
  if (/&#|&colon;|\\/i.test(compact)) return false;
  if (/^https?:\/\//i.test(compact)) return true;
  if (compact.startsWith("//")) return false;
  const head = compact.split(/[/?#]/, 1)[0];
  return !SCHEME.test(compact) && !head.includes(":");
}

// El destino puede traer un paréntesis anidado (javascript:alert(1)) y espacios o tabuladores ocultos.
const INLINE_LINK = /(!?)\[([^\]]*)\]\(((?:[^()]|\([^()]*\))*)\)/g;
const REFERENCE = /^[ \t]{0,3}\[[^\]]+\]:[ \t]*<?(\S*)>?.*$/gm;

/**
 * cleanMarkdown(md) → { markdown, warnings }. Función pura y estable (la reutiliza L1).
 * Quita: comentarios HTML, etiquetas HTML crudas (conserva su texto; <script> y <style>
 * se quitan con su contenido; se conservan los autoenlaces <https://…>), imágenes
 * (queda el texto alternativo) y los enlaces que no sean http(s) ni relativos (queda el texto).
 * Conserva títulos, listas, énfasis, código y enlaces https. No valida longitud.
 */
export function cleanMarkdown(md: string): CleanMarkdown {
  const warnings: string[] = [];
  let text = md.replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/\u0000/g, "");

  // Varias pasadas: quitar una etiqueta no debe dejar otra formada (<scr<b>ipt>).
  let html = 0;
  for (let pass = 0; pass < 5; pass++) {
    const before = text;
    text = text
      .replace(/<!--[\s\S]*?(?:-->|$)/g, () => { html++; return ""; })
      .replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, () => { html++; return ""; })
      .replace(/<\/?[a-zA-Z][^>]*>?/g, (tag) => {
        if (/^<(https?:\/\/[^\s<>]+)>$/i.test(tag)) return tag;
        html++;
        return "";
      })
      .replace(/<![^>]*>?/g, () => { html++; return ""; });
    if (text === before) break;
  }
  if (html) warnings.push(`Se quitó HTML crudo (${html}).`);

  let links = 0;
  text = text.replace(INLINE_LINK, (match, bang: string, label: string, inner: string) => {
    if (bang) { links++; return label; }
    const url = inner.replace(/\s+(?:"[^"]*"|'[^']*')\s*$/, "").trim().replace(/^<|>$/g, "");
    if (safeUrl(url)) return match;
    links++;
    return label;
  });
  text = text.replace(REFERENCE, (line, url: string) => {
    if (safeUrl(url)) return line;
    links++;
    return "";
  });
  if (links) warnings.push(`Se quitaron enlaces o imágenes no permitidos (${links}).`);

  return { markdown: text.replace(/\n{3,}/g, "\n\n").trim(), warnings };
}

export function parseMarkdownDoc(raw: string): Validation<CleanMarkdown> {
  if (raw.length > MARKDOWN_DOC_MAX) return { ok: false, error: "El Markdown admite hasta 100 000 caracteres." };
  const cleaned = cleanMarkdown(raw);
  if (!cleaned.markdown) return { ok: false, error: "El Markdown está vacío." };
  return { ok: true, value: cleaned };
}
