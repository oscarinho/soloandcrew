import { IMAGE_SIZES, type ImageSize, type ProviderId } from "./providers/types";

export const TEXT_PROVIDERS = ["openai_compatible", "anthropic", "google"] as const;
export type TextProvider = (typeof TEXT_PROVIDERS)[number];

export function generationInputs(input: unknown) {
  if (!input || typeof input !== "object" || !("model" in input) || !("prompt" in input)
    || typeof input.model !== "string" || typeof input.prompt !== "string") return null;

  const model = input.model.trim();
  const prompt = input.prompt.trim();
  if (!model || Array.from(model).length > 80 || /\p{Cc}/u.test(model)
    || !prompt || Array.from(prompt).length > 8000 || prompt.includes("\0")) return null;
  return { model, prompt };
}

export function generationProvider(input: unknown, kind: "text" | "image"): TextProvider | null {
  if (kind === "image") return "openai_compatible";
  if (!input || typeof input !== "object" || !("provider" in input)) return "openai_compatible";
  const value = input.provider;
  return TEXT_PROVIDERS.find((id) => id === value) ?? null;
}

export function isKeyProvider(value: unknown): value is TextProvider {
  return typeof value === "string" && (TEXT_PROVIDERS as readonly string[]).includes(value);
}

export function forcedBaseUrl(provider: TextProvider): string | null {
  if (provider === "anthropic") return "https://api.anthropic.com/v1";
  if (provider === "google") return "https://generativelanguage.googleapis.com/v1beta";
  return null;
}

export function generationSize(input: unknown): ImageSize | null {
  return IMAGE_SIZES.find((size) => size === input) ?? null;
}

export function generationTitle(prompt: string): string {
  return Array.from(prompt.split(/\r?\n/, 1)[0].trim()).slice(0, 100).join("") || "Generación sin título";
}

export function validGenerationTitle(input: string): boolean {
  return Boolean(input.trim()) && Array.from(input.trim()).length <= 200 && !input.includes("\0");
}

export function generationError(code: unknown): string {
  switch (code) {
    case "credential_missing": return "El espacio necesita una clave para generar.";
    case "invalid_request": return "Revisa el modelo, el prompt y el tamaño de la solicitud.";
    case "provider_rejected": return "El proveedor rechazó la solicitud. Revisa la clave, los créditos y el modelo.";
    case "invalid_response": return "El proveedor devolvió un formato no compatible.";
    case "unsupported_kind": return "Este proveedor solo genera texto.";
    case "unsupported_provider": return "Este proveedor aún no está disponible.";
    default: return "El proveedor no está disponible. Vuelve a intentarlo.";
  }
}

export type { ProviderId };
