"use client";

import { PromptPanel } from "@/components/byoai/prompt-panel";
import { Table } from "@/components/ui/table";
import type { ParsedTasks } from "@/lib/byoai/formats/tasks";
import { TASK_VALUE_LABEL } from "@/lib/tasks/validation";
import { importTasksFromAi } from "./actions";

function TasksPreview({ rows, skipped, done }: ParsedTasks & { done: boolean }) {
  const valid = done ? [] : rows.map((row) => ({
    line: row.line,
    detail: row.title,
    date: row.due_on,
    notes: row.notes,
    value: row.value ? TASK_VALUE_LABEL[row.value] : null,
    status: "Válida",
  }));
  const omitted = skipped.map(({ line, error }) => ({
    line, detail: error, date: null, notes: null, value: null, status: "Omitida",
  }));
  const entries = [...valid, ...omitted].sort((a, b) => a.line - b.line);
  if (!entries.length) return null;
  return (
    <div className="overflow-x-auto">
      <Table>
        <thead><tr><th>Fila</th><th>Tarea o motivo</th><th>Fecha</th><th>Notas</th><th>Valor</th><th>Estado</th></tr></thead>
        <tbody>
          {entries.map((row) => (
            <tr key={row.line}>
              <td>{row.line}</td><td className="break-words">{row.detail}</td><td>{row.date ?? "—"}</td>
              <td className="whitespace-pre-wrap break-words">{row.notes ?? "—"}</td>
              <td>{row.value ?? "—"}</td><td>{row.status}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

export function TaskPrompt({ context }: { context: string }) {
  return (
    <PromptPanel
      module="tareas"
      context={context}
      confirmLabel="Crear tareas válidas"
      action={importTasksFromAi}
      renderPreview={(parsed, done) => <TasksPreview {...parsed} done={done} />}
      canConfirm={({ rows }) => rows.length > 0}
    />
  );
}
