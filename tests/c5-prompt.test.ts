import { describe, expect, it } from "vitest";
import { buildDraftPrompt, cleanDraft } from "@/lib/content/prompt";
import { CHANNEL_LABEL, type Channel } from "@/lib/content/validation";

describe("buildDraftPrompt", () => {
  it.each([
    ["linkedin", "párrafos cortos"],
    ["instagram", "pie de foto"],
    ["facebook", "invita a comentar"],
    ["youtube", "descripción"],
    ["tiktok", "pie breve"],
    ["newsletter", "asunto"],
    ["otro", "párrafos breves"],
  ] satisfies [Channel, string][])("da indicaciones para %s", (channel, format) => {
    const prompt = buildDraftPrompt({ title: "Una idea", channel });
    expect(prompt).toContain(CHANNEL_LABEL[channel]);
    expect(prompt).toContain(format);
    expect(prompt).toContain("Una idea");
    expect(prompt).toContain(channel === "instagram" || channel === "tiktok" ? "añade de" : "No uses hashtags");
  });

  it("incluye la voz aprobada, sus ejemplos y lo que se debe evitar", () => {
    const prompt = buildDraftPrompt({
      title: "Una idea",
      channel: "linkedin",
      brandVoice: { voice: "Tono cercano", voice_examples: ["Hola, equipo"], avoid: ["Jerga"] },
    });
    expect(prompt).toContain("voz de marca aprobada");
    expect(prompt).toContain("Tono cercano");
    expect(prompt).toContain("Hola, equipo");
    expect(prompt).toContain("Jerga");
  });

  it("omite la voz de marca si no existe", () => {
    expect(buildDraftPrompt({ title: "Una idea", channel: "linkedin", brandVoice: null })).not.toMatch(/voz de marca/i);
  });

  it("recorta las indicaciones hasta el límite del prompt y conserva el contexto", () => {
    const prompt = buildDraftPrompt({
      title: "Una idea",
      channel: "instagram",
      notes: "Empieza aquí. " + "x".repeat(9000) + "Fin",
      brandVoice: { voice: "Tono cercano", voice_examples: [], avoid: [] },
    });
    expect(prompt).toHaveLength(8000);
    expect(prompt).toContain("Una idea");
    expect(prompt).toContain("Tono cercano");
    expect(prompt).toContain("Indicaciones:\nEmpieza aquí.");
    expect(prompt).not.toContain("Fin");
  });
});

describe("cleanDraft", () => {
  it.each(['  "  Un borrador  "  ', "  «Un borrador» ", " ‘Un borrador’ ", " Un borrador "])(
    "limpia %j",
    (text) => expect(cleanDraft(text)).toBe("Un borrador"),
  );

  it("conserva comillas internas", () => {
    expect(cleanDraft(' Texto con "comillas" ')).toBe('Texto con "comillas"');
  });

  it("recorta el borrador a 20000 caracteres", () => {
    expect(cleanDraft(`"${"x".repeat(21000)}"`)).toBe("x".repeat(20000));
    expect(cleanDraft("🌿".repeat(20001))).toBe("🌿".repeat(20000));
  });
});
