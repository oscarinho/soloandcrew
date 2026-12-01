export type ByoaiModule =
  | "contenido" | "tareas" | "personas" | "conversacion" | "pizarra" | "editor" | "documentos" | "paginas";
export type ByoaiFormat =
  | "markdown" | "tasks" | "contacts_csv" | "interaction_json"
  | "excalidraw_skeleton" | "mermaid" | "design_document" | "markdown_doc";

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
  skeleton: '[{"type":"ellipse","x":0,"y":0,"width":160,"height":100,"label":{"text":"Inicio"}},'
    + '{"type":"rectangle","x":240,"y":0,"width":160,"height":100,"backgroundColor":"#b2f2bb","label":{"text":"Listo"}}]',
  mermaid: "flowchart TD\n  A[Inicio] --> B{¿Todo listo?}\n  B -->|Sí| C[Publicar]\n  B -->|No| D[Revisar]\n  D --> B",
  design: '{"version":1,"width":1080,"height":1080,"background":"#ffffff","layers":['
    + '{"id":"fondo","type":"shape","shape":"rect","x":0,"y":0,"width":1080,"height":1080,"rotation":0,"fill":"#e0f2fe","stroke":"#1f2937","strokeWidth":0},'
    + '{"id":"titulo","type":"text","x":80,"y":440,"width":920,"height":160,"rotation":0,"text":"Título del diseño","fontFamily":"system-ui","fontSize":72,"fontWeight":"bold","fill":"#0f172a","align":"center"}]}',
  document: "# Plan del proyecto\n\n## Objetivo\nDescribe el objetivo en una frase.\n\n## Pasos\n- Primer paso\n- Segundo paso\n\nMás información en [el sitio](https://example.com).",
  page: "# Guía rápida\n\nIntroducción breve.\n\n1. Primer paso\n2. Segundo paso",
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
  {
    id: "formas", module: "pizarra", title: "Formas para la pizarra", format: "excalidraw_skeleton", example: examples.skeleton,
    body: instruction("Dibuja lo que se pide como un arreglo JSON de elementos de Excalidraw. Tipos permitidos: rectangle, ellipse, diamond, text, arrow y line. Cada elemento lleva type, x e y; opcionales width, height, backgroundColor y strokeColor (#rrggbb), label.text, y start/end con {\"id\":\"…\"} en las flechas. Máximo 500 elementos; sin imágenes ni enlaces.", "json", examples.skeleton),
  },
  {
    id: "mermaid", module: "pizarra", title: "Diagrama Mermaid", format: "mermaid", example: examples.mermaid,
    body: instruction("Escribe un diagrama en sintaxis Mermaid (flowchart, sequence, class, ER o state), de hasta 20 000 caracteres y 300 conexiones.", "mermaid", examples.mermaid),
  },
  {
    id: "diseno", module: "editor", title: "Diseño con texto y formas", format: "design_document", example: examples.design,
    body: instruction("Crea un diseño como JSON v1: version 1, width y height enteros (hasta 4096), background #rrggbb y layers. Cada capa lleva id (letras, números, - o _), type, x, y, width, height y rotation. Capas text: text, fontFamily (system-ui, Georgia, Times New Roman, Arial, Courier New o Verdana), fontSize, fontWeight (normal o bold), fill y align. Capas shape: shape (rect, ellipse o line), fill, stroke y strokeWidth. No uses capas image ni SVG.", "json", examples.design),
  },
  {
    id: "documento", module: "documentos", title: "Documento en Markdown", format: "markdown_doc", example: examples.document,
    body: instruction("Redacta un documento en Markdown de hasta 100 000 caracteres con títulos, listas y enlaces https. No uses HTML ni imágenes.", "markdown", examples.document),
  },
  {
    id: "pagina", module: "paginas", title: "Página en Markdown", format: "markdown_doc", example: examples.page,
    body: instruction("Redacta una página en Markdown de hasta 100 000 caracteres con títulos, listas, negritas y enlaces https. No uses HTML ni imágenes.", "markdown", examples.page),
  },
] as const satisfies readonly Template[];

export type ByoaiTemplate = (typeof BYOAI_TEMPLATES)[number];
