import { normalizeBaseUrl } from "../base-url";
import type { ImageMime, ProviderAdapter, ProviderRequest, TextRequest, Usage } from "./types";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const maxBase64Length = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function first(value: unknown) {
  return object(Array.isArray(value) ? value[0] : undefined);
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
}

function usage(value: unknown): Usage {
  const data = object(value);
  return {
    inputTokens: count(data.prompt_tokens) ?? count(data.input_tokens),
    outputTokens: count(data.completion_tokens) ?? count(data.output_tokens),
    units: count(data.units) ?? count(data.images),
  };
}

function request(input: TextRequest, path: string, body: ProviderRequest["body"]): ProviderRequest {
  const base = normalizeBaseUrl(input.baseUrl);
  if (!base) throw new Error("URL base no admitida");
  return {
    url: base + path,
    method: "POST",
    headers: { Authorization: `Bearer ${input.key}`, "Content-Type": "application/json" },
    body,
  };
}

export function imageMimeFromBase64(value: string): ImageMime | null {
  if (!value || value.length > maxBase64Length || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  if (value.startsWith("iVBORw0KGgo")) return "image/png";
  if (value.startsWith("/9j/")) return "image/jpeg";
  return null;
}

export const openAICompatible: ProviderAdapter = {
  id: "openai_compatible",
  supports: { text: true, image: true, audio: false },

  buildTextRequest(input) {
    return request(input, "/chat/completions", {
      model: input.model.trim(), messages: [{ role: "user", content: input.prompt.trim() }],
    });
  },

  parseTextResponse(response) {
    const data = object(response);
    if (data.error) return { error: "provider_rejected" };
    const content = object(first(data.choices).message).content;
    if (typeof content !== "string" || !content.trim()) return { error: "invalid_response" };
    return { text: content.slice(0, 100000), usage: usage(data.usage) };
  },

  buildImageRequest(input) {
    const model = input.model.trim();
    const body: ProviderRequest["body"] = { model, prompt: input.prompt.trim(), size: input.size, n: 1 };
    if (!model.startsWith("gpt-image-") && model !== "chatgpt-image-latest") body.response_format = "b64_json";
    return request(input, "/images/generations", body);
  },

  parseImageResponse(response) {
    const data = object(response);
    if (data.error) return { error: "provider_rejected" };
    const b64 = first(data.data).b64_json;
    const mime = typeof b64 === "string" ? imageMimeFromBase64(b64) : null;
    if (typeof b64 !== "string" || !mime) return { error: "invalid_response" };
    return { b64, mime, usage: usage(data.usage) };
  },
};
