import { describe, expect, it } from "vitest";
import { ANTHROPIC_BASE_URL, GOOGLE_BASE_URL } from "@/lib/generacion/base-url";
import { anthropic } from "@/lib/generacion/providers/anthropic";
import { google } from "@/lib/generacion/providers/google";

const fakeKey = "sk-test-not-a-real-key-g2xx";

describe("G2 adaptador Anthropic", () => {
  it("arma POST /messages con x-api-key y anthropic-version", () => {
    const request = anthropic.buildTextRequest({
      baseUrl: ANTHROPIC_BASE_URL, key: fakeKey, model: " claude-test ", prompt: " Hola ",
    });
    expect(request.url).toBe(`${ANTHROPIC_BASE_URL}/messages`);
    expect(request.method).toBe("POST");
    expect(request.headers["x-api-key"]).toBe(fakeKey);
    expect(request.headers["anthropic-version"]).toBe("2023-06-01");
    expect(request.headers.Authorization).toBeUndefined();
    expect(request.body).toEqual({
      model: "claude-test",
      max_tokens: 2048,
      messages: [{ role: "user", content: "Hola" }],
    });
  });

  it("concatena bloques de texto y lee usage", () => {
    const response = {
      content: [
        { type: "text", text: "Uno" },
        { type: "tool_use", id: "x" },
        { type: "text", text: "Dos" },
      ],
      usage: { input_tokens: 12, output_tokens: 4 },
    };
    expect(anthropic.parseTextResponse(response)).toEqual({
      text: "UnoDos",
      usage: { inputTokens: 12, outputTokens: 4, units: null },
    });
  });

  it("trata type=error como provider_rejected sin filtrar la key", () => {
    const rejected = anthropic.parseTextResponse({ type: "error", error: { message: `Echo ${fakeKey}` } });
    expect(rejected).toEqual({ error: "provider_rejected" });
    expect(JSON.stringify(rejected).includes(fakeKey)).toBe(false);
  });

  it("sin usage válido sigue devolviendo texto", () => {
    expect(anthropic.parseTextResponse({ content: [{ type: "text", text: "Solo" }] })).toEqual({
      text: "Solo",
      usage: { inputTokens: null, outputTokens: null, units: null },
    });
  });

  it("soporta solo texto", () => {
    expect(anthropic.supports).toEqual({ text: true, image: false, audio: false });
  });
});

describe("G2 adaptador Google", () => {
  it("arma generateContent con x-goog-api-key y sin key= en la URL", () => {
    const request = google.buildTextRequest({
      baseUrl: GOOGLE_BASE_URL, key: fakeKey, model: "gemini-2.0-flash", prompt: "Hola",
    });
    expect(request.url).toBe(`${GOOGLE_BASE_URL}/models/gemini-2.0-flash:generateContent`);
    expect(request.url.includes("key=")).toBe(false);
    expect(request.headers["x-goog-api-key"]).toBe(fakeKey);
    expect(request.headers.Authorization).toBeUndefined();
    expect(request.body).toEqual({
      contents: [{ role: "user", parts: [{ text: "Hola" }] }],
    });
  });

  it("concatena varias parts y lee usageMetadata", () => {
    const response = {
      candidates: [{ content: { parts: [{ text: "A" }, { text: "B" }] } }],
      usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3 },
    };
    expect(google.parseTextResponse(response)).toEqual({
      text: "AB",
      usage: { inputTokens: 9, outputTokens: 3, units: null },
    });
  });

  it("sin candidates → invalid_response", () => {
    expect(google.parseTextResponse({})).toEqual({ error: "invalid_response" });
  });

  it("rechaza modelo con / o ?", () => {
    expect(() => google.buildTextRequest({
      baseUrl: GOOGLE_BASE_URL, key: fakeKey, model: "gemini/flash", prompt: "x",
    })).toThrow("invalid_request");
    expect(() => google.buildTextRequest({
      baseUrl: GOOGLE_BASE_URL, key: fakeKey, model: "gemini?x=1", prompt: "x",
    })).toThrow("invalid_request");
  });

  it("soporta solo texto", () => {
    expect(google.supports).toEqual({ text: true, image: false, audio: false });
  });
});
