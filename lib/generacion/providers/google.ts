import { normalizeBaseUrl } from "../base-url";
import type { ProviderAdapter, ProviderRequest, TextRequest, Usage } from "./types";

const MODEL_RE = /^[A-Za-z0-9._-]{1,80}$/;

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
}

function usage(value: unknown): Usage {
  const data = object(value);
  return {
    inputTokens: count(data.promptTokenCount),
    outputTokens: count(data.candidatesTokenCount),
    units: null,
  };
}

function unimplemented(): never {
  throw new Error("Aún no implementado");
}

export function isGoogleModel(model: string): boolean {
  return MODEL_RE.test(model);
}

export const google: ProviderAdapter = {
  id: "google",
  supports: { text: true, image: false, audio: false },

  buildTextRequest(input: TextRequest): ProviderRequest {
    const model = input.model.trim();
    if (!MODEL_RE.test(model)) throw new Error("invalid_request");
    const base = normalizeBaseUrl(input.baseUrl);
    if (!base) throw new Error("URL base no admitida");
    return {
      url: `${base}/models/${model}:generateContent`,
      method: "POST",
      headers: {
        "x-goog-api-key": input.key,
        "Content-Type": "application/json",
      },
      body: {
        contents: [{ role: "user", parts: [{ text: input.prompt.trim() }] }],
      },
    };
  },

  parseTextResponse(response) {
    const data = object(response);
    if (data.error) return { error: "provider_rejected" };
    const candidate = object(Array.isArray(data.candidates) ? data.candidates[0] : undefined);
    const content = object(candidate.content);
    const parts = Array.isArray(content.parts) ? content.parts : [];
    let text = "";
    for (const part of parts) {
      const item = object(part);
      if (typeof item.text === "string") text += item.text;
    }
    if (!text.trim()) return { error: "invalid_response" };
    return { text: text.slice(0, 100000), usage: usage(data.usageMetadata) };
  },

  buildImageRequest: unimplemented,
  parseImageResponse: unimplemented,
};
