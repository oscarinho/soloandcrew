import { normalizeBaseUrl } from "../base-url";
import type { ProviderAdapter, ProviderRequest, TextRequest, Usage } from "./types";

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
    inputTokens: count(data.input_tokens),
    outputTokens: count(data.output_tokens),
    units: null,
  };
}

function unimplemented(): never {
  throw new Error("Aún no implementado");
}

export const anthropic: ProviderAdapter = {
  id: "anthropic",
  supports: { text: true, image: false, audio: false },

  buildTextRequest(input: TextRequest): ProviderRequest {
    const base = normalizeBaseUrl(input.baseUrl);
    if (!base) throw new Error("URL base no admitida");
    return {
      url: `${base}/messages`,
      method: "POST",
      headers: {
        "x-api-key": input.key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: {
        model: input.model.trim(),
        max_tokens: 2048,
        messages: [{ role: "user", content: input.prompt.trim() }],
      },
    };
  },

  parseTextResponse(response) {
    const data = object(response);
    if (data.type === "error") return { error: "provider_rejected" };
    const blocks = Array.isArray(data.content) ? data.content : [];
    let text = "";
    for (const block of blocks) {
      const item = object(block);
      if (item.type === "text" && typeof item.text === "string") text += item.text;
    }
    if (!text.trim()) return { error: "invalid_response" };
    return { text: text.slice(0, 100000), usage: usage(data.usage) };
  },

  buildImageRequest: unimplemented,
  parseImageResponse: unimplemented,
};
