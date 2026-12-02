const CODE = /(^ {0,3}(?:\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n^ {0,3}(?:\x60{3,}|~{3,})[ \t]*(?=\n|$)|$)|(\x60+)[^\n]*?\2)/gm;

export function outsideCode(markdown: string, rewrite: (part: string) => string): string {
  let out = "";
  let end = 0;
  for (const match of markdown.matchAll(CODE)) {
    out += rewrite(markdown.slice(end, match.index)) + match[0];
    end = match.index + match[0].length;
  }
  return out + rewrite(markdown.slice(end));
}

export function markdownLabel(text: string) {
  return text.replace(/[\\[\]\x60*_~<>!]/g, "\\$&");
}

export const inlineLink = /(?<!\\)(!?)\[((?:\\.|[^\]\\\n])*)\]\((<[^>\n]*>|(?:[^()\n]|\([^()\n]*\))*)\)/g;

export function linkDestination(destination: string) {
  return destination.trim().replace(/\s+(?:"[^"]*"|'[^']*')$/, "").replace(/^<|>$/g, "");
}

export function rewriteWikilinks(
  markdown: string,
  resolve: (target: string) => string | undefined,
  image?: (target: string, label: string) => string,
) {
  const unresolved: string[] = [];
  const rewritten = outsideCode(markdown, (part) => part.replace(
    /(?<!\\)(!?)\[\[([^\]\n]+)\]\]/g,
    (_match, embed: string, inner: string) => {
      const separator = inner.indexOf("|");
      const target = (separator < 0 ? inner : inner.slice(0, separator)).trim();
      const alias = separator < 0 ? "" : inner.slice(separator + 1).trim();
      const note = target.split("#", 1)[0].trim();
      const label = alias || note || target;
      if (embed && image) return image(note, label);
      const href = embed ? undefined : resolve(note);
      if (href) return "[" + markdownLabel(label) + "](" + href + ")";
      unresolved.push(target);
      return markdownLabel(label);
    },
  ));
  return { markdown: rewritten, unresolved };
}

export function relativeTarget(source: string, destination: string): string | undefined {
  if (!destination || /^([a-z][a-z0-9+.-]*:|\/)/i.test(destination)) return;
  const path = destination.split(/[?#]/, 1)[0];
  if (!path) return source;
  try {
    const parts = source.split("/").slice(0, -1);
    for (const segment of path.split("/")) {
      const part = decodeURIComponent(segment).normalize("NFC");
      if (!part || part === ".") continue;
      if (/[/\\\p{Cc}]/u.test(part)) return;
      if (part === "..") {
        if (!parts.length) return;
        parts.pop();
      } else {
        parts.push(part);
      }
    }
    return parts.join("/");
  } catch {
    return;
  }
}

export function relativeLink(from: string, to: string) {
  const source = from.split("/").slice(0, -1);
  const target = to.split("/");
  while (source.length && source[0] === target[0]) {
    source.shift();
    target.shift();
  }
  return "../".repeat(source.length) + target.map((part) => encodeURIComponent(part).replace(/[()]/g, (char) =>
    char === "(" ? "%28" : "%29")).join("/");
}
