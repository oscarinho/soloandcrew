export function sanitizeProviderError(message: string, key: string): string {
  const clean = key ? message.replaceAll(key, "[oculto]") : message;
  return clean.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim().slice(0, 240);
}
