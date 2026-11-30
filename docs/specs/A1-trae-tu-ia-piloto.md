# A1 — Trae tu propia IA en Contenido, Tareas y CRM: «Copiar prompt» y «Pegar resultado»

- Módulo: Contenido, Tareas y CRM (piloto)
- Decidido por Óscar (30 nov 2026): entra **antes del piloto**. El prompt copiado **no lleva datos de contactos**: en esta tarjeta no hay casilla para incluirlos. Sin integraciones por API con Notion, Google ni Canva: solo archivos, `mailto:` y copiar y pegar.
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: R1 (toca `app/espacio/tareas/**` y `lib/tasks/validation.ts`, y usa `value_tag`). Funcionalmente necesita E1 (piezas), C3b (tareas), I1 (importar CSV) y C4 (registrar conversación), todas ya en `main`.
- Migración: **ninguna**. Si crees que hace falta una, para y anótalo en `.agent-logs/TAREAS-OSCAR.md`.
- Te necesita: solo fusionar.

## Objetivo

Usar cualquier IA (ChatGPT, Claude, Gemini, Grok) sin coste de API. Solo & Crew arma el prompt con el formato exacto, la persona lo pega en su IA y trae de vuelta el resultado. La app lo valida, enseña una vista previa y no guarda nada hasta que se confirma. El servidor no llama a ninguna IA en este flujo. Las claves propias (G1/G2) siguen siendo la vía de pago opcional y no cambian.

## Alcance

Biblioteca (pura, en `lib/byoai/`):

- `templates.ts`: registro tipado `BYOAI_TEMPLATES` con `id`, `module` (`contenido` | `tareas` | `personas` | `conversacion`), `title`, `format` (`markdown` | `tasks` | `contacts_csv` | `interaction_json`), `body`, `example`. El `body` lleva `{{peticion}}` y `{{contexto}}` y termina con la orden: «Responde solo con un bloque de código ```<formato>, sin texto antes ni después». Plantillas mínimas:
  - Contenido: «Post de LinkedIn», «Carrusel (texto por diapositiva)», «Newsletter corta».
  - Tareas: «Plan de tareas para un objetivo».
  - Personas: «Lista de contactos desde una nota».
  - Conversación: «Resumen y siguiente paso».
- `render.ts`: `renderPrompt(template, { peticion, contexto })`. Escapa las llaves dobles del texto del usuario, limita `peticion` a 2000 y `contexto` a 4000, y nunca concatena datos sin marcarlos.
- `context.ts`: `buildContext({ workspaceName, brandVoice? })`, sin opción para incluir contactos. Por defecto solo lleva el nombre del espacio y, si existe, el campo `voice` de la versión vigente del brand kit (`brand_kit_version`, B1), recortado a 1000. **Nunca** lleva emails, teléfonos ni notas de contactos.
- `extract.ts`: `extractBlock(pasted, format)`. Toma el primer bloque cercado del lenguaje esperado o, si no hay, el texto entero. Quita el BOM y normaliza los saltos de línea. Rechaza más de 100 000 caracteres antes de procesar.
- `formats/markdown-piece.ts`: `parsePiece(md)` → `{ title, body }`. El título sale del primer `# ` (1 a 160) y el cuerpo del resto (≤ 20 000, el mismo límite que `content_piece.body`). Sin título, error «Falta un título (# …)».
- `formats/tasks.ts`: `parseTasks(text)` acepta CSV `titulo,fecha,notas,valor` (con `lib/csv.ts`) o JSON `[{title,due_on,notes,value}]` validado con zod `strict`. Hasta 100 filas, título de 1 a 200, `due_on` como `AAAA-MM-DD` válida, notas ≤ 2000 y `value` ∈ `vende`, `construye`, `mantiene` o vacío. Devuelve `{ rows, skipped: [{line, error}] }`.
- `formats/interaction.ts`: `parseInteraction(json)` → `{ summary ≤ 2000, next_step ≤ 200, next_due_on? }` con zod `strict`.
- Contactos: **no** crees un parser nuevo. Usa `lib/crm/import.ts` y `lib/csv.ts` tal cual.

UI (sin librerías nuevas; componentes de `components/ui`):

- `components/byoai/prompt-panel.tsx` (cliente): selector de plantilla, campo «¿Qué quieres?», vista previa del prompt completo (texto plano, solo lectura) y botón **Copiar prompt** (`navigator.clipboard.writeText`; si falla, el texto queda seleccionado para copiar a mano). Debajo, **Pegar resultado** (textarea) y **Revisar**, que llama a la Server Action de su módulo en modo `preview`. La vista previa es siempre texto, o Markdown pasado por `lib/markdown.ts`. Nunca `dangerouslySetInnerHTML` con lo pegado.
- `app/espacio/contenido`: «Crear con tu IA» abre el panel. Al confirmar se crea una pieza en estado `idea` (por la misma ruta que `createPiece`), con el título y el cuerpo. Añade también, en cada pieza, **Copiar como Markdown** y **Descargar .md**, que sirven para Google Docs: «Pegar desde Markdown» o «Archivo → Abrir».
- `app/espacio/tareas`: «Crear con tu IA». La vista previa es una tabla de filas válidas y omitidas. Al confirmar, inserta las válidas en un solo `insert` con la sesión del usuario (decide la RLS de `task`) y muestra «N tareas creadas, M omitidas».
- `app/espacio/personas/importar`: pestaña «Pegar CSV», además de «Subir archivo», que entra en el mismo flujo de I1 (mapeo, duplicados y confirmación). Añade la plantilla «Lista de contactos» con el panel.
- `app/espacio/personas/[id]`: en «Registrar conversación», «Rellenar con tu IA», que llena el formulario de C4 con `parseInteraction` y **no guarda** hasta que se pulsa el botón de siempre.
- En el CRM, en el siguiente paso de un contacto con email, **Escribir correo**: un enlace `mailto:` con el asunto y el cuerpo codificados con `encodeURIComponent`, que solo se muestra si el email pasa la validación de C1. No envía nada.

Server Actions: toda validación se repite en el servidor con las mismas funciones de `lib/byoai/`. Las acciones aceptan `mode: 'preview' | 'confirm'`. `confirm` vuelve a parsear el texto (no confía en la vista previa del cliente).

## Archivos propios

`lib/byoai/**`, `components/byoai/**`, `app/espacio/contenido/**`, `app/espacio/tareas/**`, `app/espacio/personas/importar/**`, `app/espacio/personas/[id]/page.tsx` (solo el botón y el relleno), `app/espacio/personas/ui.tsx` (solo «Escribir correo»), `tests/a1-*.test.ts`.

No toques: migraciones, `lib/supabase/types.ts`, `lib/crm/import.ts`, `lib/csv.ts`, `lib/markdown.ts` (solo los importas), `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `lib/generacion/**`, `package.json`.

## Fuera de alcance

Plantillas propias del usuario guardadas en base de datos, llamar a la IA desde el servidor (eso es G1/G2), Pizarra, Diseño, Documentos y Páginas (A2), enviar correos, Gmail o Google APIs, adjuntar archivos al prompt.

## Criterios de aceptación (criterio de terminado)

El owner copia el prompt «Post de LinkedIn», pega una respuesta con un bloque ```markdown y ve la vista previa. Al confirmar, la pieza aparece en Contenido como idea. Pega 5 tareas en CSV con una fecha mala: se crean 4 y la mala sale como omitida con su línea. Pega un CSV de contactos y entra al flujo de I1. Rellena una conversación desde JSON y no se guarda hasta pulsar «Registrar». Un `<script>` pegado se ve como texto en todas las vistas previas. Un viewer no ve los botones de crear. Lint, typecheck, test y build en verde.

## Pruebas obligatorias

- `tests/a1-byoai-unit.test.ts`:
  - `extractBlock`: con bloque cercado, sin bloque, con dos bloques (toma el primero del formato), con BOM y con más de 100 000 caracteres.
  - `renderPrompt`: sustituye los marcadores, escapa `{{` en la petición y respeta los límites.
  - `buildContext`: nunca incluye email ni teléfono aunque se le pasen.
  - `parsePiece`: sin título, título de más de 160, cuerpo de más de 20 000 y un `<script>` que se conserva como texto.
  - `parseTasks`: CSV y JSON, 101 filas, fecha `2026-02-30`, `value` desconocido, claves extra en JSON (rechaza por `strict`).
  - `parseInteraction`: campos de más y límites.
- `tests/a1-acciones.test.ts` con el cliente de Supabase simulado: `confirm` vuelve a validar y no inserta filas inválidas, las tareas se insertan en un solo `insert` y un error de RLS se traduce a «No tienes permiso…» sin filtrar detalles.
- Caso de seguridad: `mailto:` con un email que contiene `?cc=` o un salto de línea no se genera.
