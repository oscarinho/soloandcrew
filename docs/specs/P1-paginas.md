# P1 — Páginas sencillas con búsqueda y etiquetas

- Módulo: Páginas
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: E1
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Notas y documentos del negocio (oferta, reunión, caso) con búsqueda y etiquetas, enlazables a una empresa.

## Alcance

- Migración nueva `page`: `id`, `workspace_id`, `title`, `body_md` (máximo 100 000 caracteres), `tags text[]` (en minúsculas), `company_id` opcional (alcance como C1), `archived_at`, `created_by` y fechas. Índice GIN en `tags`. RLS, GRANT y auditoría como C1; los agentes solo leen.
- `lib/markdown.ts`: renderizador mínimo propio (títulos, negritas, cursivas, listas, enlaces `http(s)` y párrafos). **Escapa todo el HTML** y no permite `javascript:` ni atributos. Sin dependencias nuevas.
- `/espacio/paginas`: lista con búsqueda (`?q=` en título y cuerpo, escapada) y filtro por etiqueta; editor con área de texto y vista previa; plantillas «Oferta», «Reunión» y «Caso» que rellenan el cuerpo al crear; archivar.
- `lib/nav.ts`: Páginas pasa a `ready: true`.

## Fuera de alcance

Edición colaborativa, importación de Notion, adjuntos, páginas públicas.

## Criterios de aceptación (criterio de terminado)

El owner crea una página desde la plantilla Reunión, la etiqueta y la encuentra por búsqueda y por etiqueta. Un `<script>` en el cuerpo se muestra como texto.

## Pruebas obligatorias

- Unitarias de `markdown.ts`, con casos XSS: `<script>`, `<img onerror>`, `javascript:`, comillas en enlaces.
- `tests/p1-pages.test.ts`: alcance del contractor y del viewer, y etiquetas normalizadas.
