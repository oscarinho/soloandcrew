import type { Enums } from "@/lib/supabase/types";

export type GenKind = Enums<"gen_kind">;
export type ProviderId = Enums<"gen_provider">;
export const IMAGE_SIZES = ["1024x1024", "1024x1536", "1536x1024"] as const;
export type ImageSize = typeof IMAGE_SIZES[number];
export type ImageMime = "image/png" | "image/jpeg";

export type TextRequest = { baseUrl: string; key: string; model: string; prompt: string };
export type ImageRequest = TextRequest & { size: ImageSize };

export type ProviderRequest = {
  url: string;
  method: "POST";
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

export type Usage = { inputTokens: number | null; outputTokens: number | null; units: number | null };
export type TextResult = { text: string; usage: Usage };
export type ImageResult = { b64: string; mime: ImageMime; usage: Usage };
export type ProviderError = { error: string };

export interface ProviderAdapter {
  id: ProviderId;
  supports: { text: boolean; image: boolean; audio: boolean };
  buildTextRequest(input: TextRequest): ProviderRequest;
  parseTextResponse(response: unknown): TextResult | ProviderError;
  buildImageRequest(input: ImageRequest): ProviderRequest;
  parseImageResponse(response: unknown): ImageResult | ProviderError;
}
