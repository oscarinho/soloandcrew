import { IMAGE_SIZES, type ImageSize } from "./providers/types";

export function generationInputs(input: unknown) {
  if (!input || typeof input !== "object" || !("model" in input) || !("prompt" in input)
    || typeof input.model !== "string" || typeof input.prompt !== "string") return null;

  const model = input.model.trim();
  const prompt = input.prompt.trim();
  if (!model || Array.from(model).length > 80 || /\p{Cc}/u.test(model)
    || !prompt || Array.from(prompt).length > 8000 || prompt.includes("\0")) return null;
  return { model, prompt };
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
    default: return "El proveedor no está disponible. Vuelve a intentarlo.";
  }
}
