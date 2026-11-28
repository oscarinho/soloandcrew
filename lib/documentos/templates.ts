import type { DocumentBlock } from "./schema";

export const documentTemplates = {
  reunion: {
    title: "Reunión",
    blocks: [
      { type: "heading", content: "Agenda" },
      { type: "bulletListItem", content: "Temas para conversar" },
      { type: "heading", content: "Acuerdos" },
      { type: "paragraph", content: "" },
      { type: "heading", content: "Próximos pasos" },
      { type: "checkListItem", content: "Registrar responsable y fecha" },
    ],
  },
  oferta: {
    title: "Oferta",
    blocks: [
      { type: "heading", content: "Objetivo" },
      { type: "paragraph", content: "" },
      { type: "heading", content: "Alcance y entregables" },
      { type: "bulletListItem", content: "Entregable" },
      { type: "heading", content: "Condiciones y próximos pasos" },
      { type: "paragraph", content: "" },
    ],
  },
  caso: {
    title: "Caso",
    blocks: [
      { type: "heading", content: "Contexto" },
      { type: "paragraph", content: "" },
      { type: "heading", content: "Enfoque" },
      { type: "paragraph", content: "" },
      { type: "heading", content: "Resultados" },
      { type: "quote", content: "Hallazgo o evidencia" },
    ],
  },
} satisfies Record<string, { title: string; blocks: DocumentBlock[] }>;

export type DocumentTemplate = keyof typeof documentTemplates;

export function isDocumentTemplate(input: unknown): input is DocumentTemplate {
  return typeof input === "string" && Object.hasOwn(documentTemplates, input);
}
