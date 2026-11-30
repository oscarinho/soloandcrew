export type ByoaiModule = "contenido" | "tareas" | "personas" | "conversacion";
export type ByoaiFormat = "markdown" | "tasks" | "contacts_csv" | "interaction_json";

type Template = {
  id: string;
  module: ByoaiModule;
  title: string;
  format: ByoaiFormat;
  body: string;
  example: string;
};

function instruction(task: string, language: string, example: string): string {
  return [
    task,
    "Petición (texto de la persona): {{peticion}}",
    "Contexto del espacio y de la marca: {{contexto}}",
    "Ejemplo de estructura:",
    example,
    `Responde solo con un bloque de código \`\`\`${language}, sin texto antes ni después.`,
  ].join("\n\n");
}

const examples = {
  linkedin: "# Un cambio que ahorra tiempo\n\nCuenta el aprendizaje y termina con una pregunta.",
  carousel: "# Cómo organizar un proyecto\n\n## Diapositiva 1\nUna idea central.\n\n## Diapositiva 2\nUn ejemplo práctico.",
  newsletter: "# Novedades del mes\n\nResume una novedad y cierra con una invitación.",
  tasks: "titulo,fecha,notas,valor\nRevisar propuesta,,Preparar el borrador,vende",
  contacts: "nombre,correo,telefono,empresa,fuente,notas\nNombre de ejemplo,,,Empresa de ejemplo,,",
  interaction: '{"summary":"Revisamos los plazos.","next_step":"Preparar el calendario","next_due_on":"2026-12-01"}',
};

export const BYOAI_TEMPLATES = [
  {
    id: "linkedin", module: "contenido", title: "Post de LinkedIn", format: "markdown", example: examples.linkedin,
    body: instruction("Redacta un post de LinkedIn. Usa un título de nivel 1 y hasta 3000 caracteres de cuerpo.", "markdown", examples.linkedin),
  },
  {
    id: "carrusel", module: "contenido", title: "Carrusel (texto por diapositiva)", format: "markdown", example: examples.carousel,
    body: instruction("Escribe el texto de un carrusel. Usa un título de nivel 1 y un subtítulo por diapositiva.", "markdown", examples.carousel),
  },
  {
    id: "newsletter", module: "contenido", title: "Newsletter corta", format: "markdown", example: examples.newsletter,
    body: instruction("Redacta una newsletter corta, con un título de nivel 1 y una invitación a actuar.", "markdown", examples.newsletter),
  },
  {
    id: "plan", module: "tareas", title: "Plan de tareas para un objetivo", format: "tasks", example: examples.tasks,
    body: instruction("Propón hasta 100 tareas. Usa las columnas titulo,fecha,notas,valor. Fecha en AAAA-MM-DD o vacía. Valor: vende, construye, mantiene o vacío.", "csv", examples.tasks),
  },
  {
    id: "contactos", module: "personas", title: "Lista de contactos desde una nota", format: "contacts_csv", example: examples.contacts,
    body: instruction("Organiza los contactos descritos como CSV con columnas nombre,correo,telefono,empresa,fuente,notas. Deja en blanco los datos que no conozcas.", "csv", examples.contacts),
  },
  {
    id: "resumen", module: "conversacion", title: "Resumen y siguiente paso", format: "interaction_json", example: examples.interaction,
    body: instruction("Resume la conversación en hasta 2000 caracteres y propón un siguiente paso de hasta 160. Omite next_due_on si no conoces la fecha.", "json", examples.interaction),
  },
] as const satisfies readonly Template[];

export type ByoaiTemplate = (typeof BYOAI_TEMPLATES)[number];
