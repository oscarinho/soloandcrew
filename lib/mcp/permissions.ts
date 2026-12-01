export const GRANT_OPTIONS = [
  { arg: "p_can_propose", scope: "propose", label: "Permitir que proponga tareas (las apruebas tú)", short: "Proponer tareas" },
  { arg: "p_create_task", scope: "task.create_direct", label: "Permitir que cree tareas (sin pasar por Aprobaciones)", short: "Crear tareas" },
  { arg: "p_create_draft", scope: "content.draft", label: "Permitir que cree piezas de contenido en borrador", short: "Crear borradores" },
  { arg: "p_capture_idea", scope: "content.idea", label: "Permitir que capture ideas (piezas en estado Idea)", short: "Capturar ideas" },
] as const;

export function grantOptions(formData: FormData) {
  return {
    p_can_propose: formData.get("p_can_propose") === "on",
    p_create_task: formData.get("p_create_task") === "on",
    p_create_draft: formData.get("p_create_draft") === "on",
    p_capture_idea: formData.get("p_capture_idea") === "on",
  };
}
