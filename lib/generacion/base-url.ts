export const GENERATION_BASE_URLS = [
  "https://api.openai.com/v1",
  "https://api.groq.com/openai/v1",
  "https://openrouter.ai/api/v1",
  "https://api.x.ai/v1",
  "https://api.deepseek.com/v1",
  "https://api.anthropic.com/v1",
  "https://generativelanguage.googleapis.com/v1beta",
] as const;

/** URLs que el usuario puede elegir para «Compatible con OpenAI». */
export const OPENAI_COMPATIBLE_BASE_URLS = [
  "https://api.openai.com/v1",
  "https://api.groq.com/openai/v1",
  "https://openrouter.ai/api/v1",
  "https://api.x.ai/v1",
  "https://api.deepseek.com/v1",
] as const;

export const ANTHROPIC_BASE_URL = "https://api.anthropic.com/v1";
export const GOOGLE_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

export function normalizeBaseUrl(input: string): string | null {
  if (Array.from(input).length > 300) return null;
  const normalized = (input.replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, "") || GENERATION_BASE_URLS[0])
    .replace(/^https:\/\/([a-z.]+):443\//, "https://$1/")
    .replace(/\/+$/, "");
  return GENERATION_BASE_URLS.find((url) => url === normalized) ?? null;
}
