import type { ProviderAdapter, ProviderId } from "./types";

function unimplemented(): never {
  throw new Error("Aún no implementado");
}

function stub(id: Exclude<ProviderId, "openai_compatible">): ProviderAdapter {
  return {
    id,
    supports: { text: false, image: false, audio: false },
    buildTextRequest: unimplemented,
    parseTextResponse: unimplemented,
    buildImageRequest: unimplemented,
    parseImageResponse: unimplemented,
  };
}

export const anthropic = stub("anthropic");
export const xai = stub("xai");
export const google = stub("google");
export const elevenlabs = stub("elevenlabs");
