export const GENERATION_BASE_URLS = [
  "https://api.openai.com/v1",
  "https://api.groq.com/openai/v1",
  "https://openrouter.ai/api/v1",
  "https://api.x.ai/v1",
  "https://api.deepseek.com/v1",
] as const;

export function normalizeBaseUrl(input: string): string | null {
  if (Array.from(input).length > 300) return null;
  const normalized = (input.replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, "") || GENERATION_BASE_URLS[0])
    .replace(/^https:\/\/([a-z.]+):443\//, "https://$1/")
    .replace(/\/+$/, "");
  return GENERATION_BASE_URLS.find((url) => url === normalized) ?? null;
}
