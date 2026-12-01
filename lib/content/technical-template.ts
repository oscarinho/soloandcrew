import { BODY_MAX, charCount } from "./validation";

export const TECHNICAL_TEMPLATE = {
  id: "pieza-tecnica",
  title: "Pieza técnica",
  sections: [
    { key: "problema", label: "Problema" },
    { key: "que_hace_claude", label: "Qué hace Claude" },
    { key: "decision_integracion", label: "Decisión de integración" },
    { key: "riesgos_gobierno", label: "Riesgos y gobierno" },
    { key: "encargo", label: "Encargo" },
    { key: "cta", label: "Llamada a la acción" },
  ],
} as const;

export type TechnicalSections = Record<(typeof TECHNICAL_TEMPLATE.sections)[number]["key"], string>;

export function assembleBody(template: TechnicalSections): string {
  const body = TECHNICAL_TEMPLATE.sections.flatMap(({ key, label }) => {
    const paragraph = template[key].trim();
    return paragraph ? [`## ${label}\n\n${paragraph}`] : [];
  }).join("\n\n");

  if (charCount(body) > BODY_MAX) throw new RangeError(`El texto admite hasta ${BODY_MAX} caracteres.`);
  return body;
}
