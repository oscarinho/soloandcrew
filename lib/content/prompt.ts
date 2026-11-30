import { BODY_MAX, CHANNEL_LABEL, TITLE_MAX, type Channel } from "./validation";

const PROMPT_MAX = 8000;

const CHANNEL_RULES: Record<Channel, string> = {
  linkedin: "Escribe entre 600 y 1200 caracteres, con una apertura clara y párrafos cortos. No uses hashtags.",
  instagram: "Escribe un pie de foto de 300 a 800 caracteres y añade de 3 a 5 hashtags relevantes al final.",
  facebook: "Escribe entre 300 y 700 caracteres, con un tono conversacional e invita a comentar. No uses hashtags.",
  youtube: "Escribe una descripción de 500 a 1200 caracteres, con un resumen y una llamada a la acción. No uses hashtags.",
  tiktok: "Escribe un pie breve de hasta 200 caracteres y añade de 2 a 4 hashtags relevantes al final.",
  newsletter: "Escribe entre 200 y 400 palabras. Incluye asunto, introducción breve y llamada a la acción. No uses hashtags.",
  otro: "Escribe entre 100 y 250 palabras en párrafos breves. No uses hashtags.",
};

type BrandVoice = {
  voice: string | null;
  voice_examples: string[];
  avoid: string[];
};

function clip(value: string, limit: number): string {
  return value.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, "").trimEnd();
}

export function buildDraftPrompt({
  title,
  channel,
  notes,
  brandVoice,
}: {
  title: string;
  channel: Channel;
  notes?: string;
  brandVoice?: BrandVoice | null;
}): string {
  const prompt = [
    "Redacta un borrador en español. Devuelve únicamente el texto de la pieza, sin comillas envolventes.",
    `Canal: ${CHANNEL_LABEL[channel]}. ${CHANNEL_RULES[channel]}`,
    `Título: ${clip(title.trim(), TITLE_MAX)}`,
  ];
  if (brandVoice) {
    const voice = brandVoice.voice?.trim();
    const examples = brandVoice.voice_examples.join("\n").trim();
    const avoid = brandVoice.avoid.join("\n").trim();
    if (voice || examples || avoid) {
      prompt.push("Adapta el texto a la voz de marca aprobada.");
      if (voice) prompt.push(`Voz: ${clip(voice, 2000)}`);
      if (examples) prompt.push(`Ejemplos de voz:\n${clip(examples, 2000)}`);
      if (avoid) prompt.push(`Evita:\n${clip(avoid, 2000)}`);
    }
  }
  const base = prompt.join("\n\n");
  const instructions = notes?.trim();
  if (!instructions) return base;
  const heading = "\n\nIndicaciones:\n";
  return base + heading + clip(instructions, PROMPT_MAX - base.length - heading.length);
}

const QUOTES = new Map([['"', '"'], ["'", "'"], ["“", "”"], ["‘", "’"], ["«", "»"]]);

export function cleanDraft(text: string): string {
  let draft = text.trim();
  if (draft.length > 1 && QUOTES.get(draft[0]) === draft.at(-1)) {
    draft = draft.slice(1, -1).trim();
  }
  return Array.from(draft).slice(0, BODY_MAX).join("").trimEnd();
}
