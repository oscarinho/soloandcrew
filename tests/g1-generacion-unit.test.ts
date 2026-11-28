import { describe, expect, it } from "vitest";
import { GENERATION_BASE_URLS, normalizeBaseUrl } from "@/lib/generacion/base-url";
import { generationInputs, generationSize } from "@/lib/generacion/input";
import { openAICompatible } from "@/lib/generacion/providers/openai-compatible";
import { anthropic, elevenlabs, google, xai } from "@/lib/generacion/providers/stubs";
import { sanitizeProviderError } from "@/lib/generacion/sanitize-error";

const fakeKey = "sk-test-not-a-real-key-xx4z";
const baseUrl = GENERATION_BASE_URLS[0];
const noUsage = { inputTokens: null, outputTokens: null, units: null };
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFKsAAAAASUVORK5CYII=";

describe("adaptador OpenAI compatible", () => {
  it("arma una petición de chat y lee el texto y sus tokens", () => {
    const request = openAICompatible.buildTextRequest({ baseUrl, key: fakeKey, model: " modelo ", prompt: " Hola " });
    expect(request.url).toBe(`${baseUrl}/chat/completions`);
    expect(request.method).toBe("POST");
    expect(request.headers.Authorization === `Bearer ${fakeKey}`).toBe(true);
    expect(request.body).toEqual({ model: "modelo", messages: [{ role: "user", content: "Hola" }] });
    const response = { choices: [{ message: { content: "Texto" } }], usage: { prompt_tokens: 11, completion_tokens: 5 } };
    expect(openAICompatible.parseTextResponse(response)).toEqual({
      text: "Texto", usage: { inputTokens: 11, outputTokens: 5, units: null },
    });
    expect(openAICompatible.parseTextResponse({ choices: response.choices })).toEqual({ text: "Texto", usage: noUsage });
  });

  it("pide una imagen base64 y omite response_format en modelos GPT Image", () => {
    const input = { baseUrl, key: fakeKey, model: "dall-e-3", prompt: "Una imagen", size: "1024x1024" } as const;
    const request = openAICompatible.buildImageRequest(input);
    expect(request.url).toBe(`${baseUrl}/images/generations`);
    expect(request.body).toEqual({
      model: "dall-e-3", prompt: "Una imagen", size: "1024x1024", n: 1, response_format: "b64_json",
    });
    expect(openAICompatible.buildImageRequest({ ...input, model: "gpt-image-1" }).body).toEqual({
      model: "gpt-image-1", prompt: "Una imagen", size: "1024x1024", n: 1,
    });

    const data = [{ b64_json: png }];
    expect(openAICompatible.parseImageResponse({ data, usage: { input_tokens: 15, output_tokens: 9, images: 1 } }))
      .toEqual({ b64: png, mime: "image/png", usage: { inputTokens: 15, outputTokens: 9, units: 1 } });
    expect(openAICompatible.parseImageResponse({ data })).toEqual({ b64: png, mime: "image/png", usage: noUsage });
  });

  it("ignora los errores externos y los resultados inesperados", () => {
    for (const parse of [openAICompatible.parseTextResponse, openAICompatible.parseImageResponse]) {
      const rejected = parse({ error: { message: `Echo ${fakeKey}` } });
      expect(JSON.stringify(rejected).includes(fakeKey)).toBe(false);
      expect(rejected).toEqual({ error: "provider_rejected" });
      expect(parse({})).toEqual({ error: "invalid_response" });
    }
    expect(openAICompatible.parseImageResponse({ data: [{ url: "https://example.test/imagen.png" }] }))
      .toEqual({ error: "invalid_response" });
  });

  it("los proveedores pendientes conservan una interfaz y un error fijos", () => {
    for (const adapter of [anthropic, xai, google, elevenlabs]) {
      expect(adapter.supports).toEqual({ text: false, image: false, audio: false });
      const input = { baseUrl, key: fakeKey, model: "modelo", prompt: "prompt", size: "1024x1024" } as const;
      expect(() => adapter.buildTextRequest(input)).toThrow("Aún no implementado");
      expect(() => adapter.buildImageRequest(input)).toThrow("Aún no implementado");
      expect(() => adapter.parseTextResponse({})).toThrow("Aún no implementado");
      expect(() => adapter.parseImageResponse({})).toThrow("Aún no implementado");
    }
  });
});

describe("validación de generación", () => {
  it("normaliza las URLs conocidas y rechaza destinos arbitrarios", () => {
    expect(normalizeBaseUrl("")).toBe(baseUrl);
    for (const url of GENERATION_BASE_URLS) expect(normalizeBaseUrl(url)).toBe(url);
    expect(normalizeBaseUrl(" https://api.openai.com:443/v1/ ")).toBe(baseUrl);
    for (const url of [
      "http://api.openai.com/v1", "https://localhost/v1", "https://127.0.0.1/v1", "https://[::1]/v1",
      "https://servidor.local/v1", "https://user@api.openai.com/v1", "https://api.openai.com:444/v1",
      "https://api.openai.com.example.test/v1", "https://api.openai.com/redir",
      "https://api.openai.com/v1?url=otra", "https://example.test/v1",
    ]) expect(normalizeBaseUrl(url)).toBeNull();
  });

  it("borra cada aparición de la clave antes de recortar el error", () => {
    const message = sanitizeProviderError(`${fakeKey}\n${"x".repeat(300)} ${fakeKey}`, fakeKey);
    expect(message.includes(fakeKey)).toBe(false);
    expect(message.startsWith("[oculto] ")).toBe(true);
    expect(message.length).toBe(240);
    expect(sanitizeProviderError("error", "")).toBe("error");
  });

  it("valida el prompt y el modelo de la ruta y usa tamaños conocidos", () => {
    expect(generationInputs({ model: " ejemplo ", prompt: " hola " })).toEqual({ model: "ejemplo", prompt: "hola" });
    expect(generationInputs({ model: "x".repeat(81), prompt: "hola" })).toBeNull();
    expect(generationInputs({ model: "m\n1", prompt: "hola" })).toBeNull();
    expect(generationInputs({ model: "ejemplo", prompt: "x".repeat(8001) })).toBeNull();
    expect(generationSize("1536x1024")).toBe("1536x1024");
    expect(generationSize("2048x2048")).toBeNull();
  });
});
