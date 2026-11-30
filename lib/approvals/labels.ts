// Etiquetas en español para la bandeja de Aprobaciones (puro, se prueba con vitest).

const PROPOSAL_TYPES: Record<string, string> = {
  content: "Contenido",
  pricing: "Precios",
  brand: "Marca",
};

/** Tipo de propuesta legible: conocido en español; si no, `foo_bar.baz` → «Foo bar baz». */
export function proposalTypeLabel(type: string): string {
  const known = PROPOSAL_TYPES[type.toLowerCase()];
  if (known) return known;
  const text = type.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Propuesta";
}

export function resourceTypeLabel(type: string): string {
  if (type === "client") return "Cliente";
  if (type === "project") return "Proyecto";
  return "Recurso";
}

export function actorLabel(actorType: string): string {
  if (actorType === "person") return "Persona";
  if (actorType === "agent") return "Agente";
  return "Desconocido";
}

export const UNNAMED_RESOURCE = "(sin nombre)";
