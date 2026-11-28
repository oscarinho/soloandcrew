# I1 — Importar contactos desde CSV

- Módulo: CRM y tareas
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: P1
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Traer contactos desde un CSV exportado de Notion u otro CRM con vista previa, mapeo de columnas y detección de duplicados. Reimportar el mismo lote no duplica nada.

## Alcance

- `lib/csv.ts`: parser propio RFC 4180 (comillas, comas y saltos de línea dentro de comillas, BOM, separador `,` o `;` detectado). Sin dependencias nuevas. Límite de 1 MB y 2000 filas.
- `/espacio/personas/importar`:
  1. Subir el archivo.
  2. Elegir qué columna va a nombre, correo, teléfono, empresa, fuente o notas.
  3. Vista previa con conteo, 5 filas de muestra y duplicados probables (mismo correo en minúsculas, o mismo nombre y empresa, contra la base y dentro del archivo).
  4. Confirmar.
- Migración nueva:
  - `import_batch`: `id`, `workspace_id`, `source` (`csv`), `batch_key` (sha256 del contenido normalizado; único por workspace), `row_count`, `created_count`, `created_by`, `created_at`. RLS solo owner y employee; GRANT explícitos.
  - `public.import_contacts(p_workspace uuid, p_batch_key text, p_rows jsonb) returns jsonb` (`security invoker`, `search_path = ''`): si el lote ya existe, devuelve el resultado original sin crear nada. Si no, crea las empresas que falten por nombre y los contactos que no sean duplicados, y registra el lote, todo en una transacción. Solo owner o employee: el contractor y el viewer reciben error.

## Fuera de alcance

Importar oportunidades o tareas, Markdown de Notion, actualizar contactos existentes, conectores con otros CRM.

## Criterios de aceptación (criterio de terminado)

Un CSV de 3 contactos (uno duplicado de la base) crea 2. Repetir la importación devuelve el mismo resultado y no crea nada.

## Pruebas obligatorias

- Unitarias de `csv.ts`: comillas escapadas, salto de línea entre comillas, BOM, `;`, fila con columnas de menos, y límites de tamaño y de filas.
- `tests/i1-import.test.ts`: idempotencia por `batch_key`, duplicado por correo, empresa creada una sola vez, el contractor y el viewer no importan.
