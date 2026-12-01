export const REQUEST_MAX = 2000;
export const CONTEXT_MAX = 4000;

function markedText(text: string, max: number): string {
  return JSON.stringify(text.slice(0, max)).replace(/\{\{|\}\}/g, (pair) =>
    pair === "{{" ? "\\u007b\\u007b" : "\\u007d\\u007d",
  );
}

export function renderPrompt(
  template: { body: string },
  { peticion, contexto }: { peticion: string; contexto: string },
): string {
  const parts = {
    peticion: markedText(peticion, REQUEST_MAX),
    contexto: markedText(contexto, CONTEXT_MAX),
  };
  return template.body.replace(/\{\{(peticion|contexto)\}\}/g,
    (_match, key: keyof typeof parts) => parts[key],
  );
}
