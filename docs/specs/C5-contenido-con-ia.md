# C5 — Borrador con IA desde una pieza de Contenido

- Módulo: Contenido
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: G2 (usa los proveedores de texto, incluidos Anthropic y Google).
- Migración: ninguna. No crees ni edites archivos en `supabase/migrations/`, ni `lib/supabase/types.ts`, ni `supabase/seed.sql`.
- Te necesita: solo fusionar. Para usarlo, tener una key guardada en Generación.

## Objetivo

Unir dos piezas que ya existen y hoy no se hablan: Contenido (E1, piezas con canal, estado y aprobación) y Generación (G1/G2, con la key de cada usuario). Desde una pieza, el owner o employee pide «Generar borrador», ve la propuesta y decide si la usa. Nada se publica ni se aprueba solo.

## Alcance

- `lib/content/prompt.ts` (puro): `buildDraftPrompt({ title, channel, notes, brandVoice })` arma el prompt en español con reglas por canal (`linkedin`, `instagram`, `facebook`, `youtube`, `tiktok`, `newsletter`, `otro`: extensión orientativa y formato, p. ej. hashtags solo en Instagram/TikTok) y la voz de marca aprobada si existe. Límite: el prompt final ≤ 8000 caracteres (el mismo de `gen_request`); recorta `notes` si hace falta. `cleanDraft(text)` quita comillas envolventes y espacios, y recorta a 20000 caracteres (límite de `content_piece.body`).
- Voz de marca: léela como ya la lee `mcp_get_context` / `lib/brand` (la versión aprobada del brand kit). Si no hay, el prompt no la menciona.
- `app/espacio/contenido/actions.ts`: acción `generateDraft(pieceId, provider, model, notes)` en servidor. Solo owner o employee (como G1). Llama a `public.gen_complete_text` con la sesión del usuario (nunca la service role) y devuelve `{ text }` o un error en español con los códigos fijos de G1 (`credential_missing` → «Primero guarda una API key en Generación», etc.). **No** escribe en la pieza.
- Segunda acción `useDraft(pieceId, text, mode)` con `mode` `replace` o `append`: actualiza `body` con las políticas existentes y, si la pieza estaba en `idea`, la pasa a `borrador`. Nunca a `aprobado` ni `publicado`.
- UI en `app/espacio/contenido/ui.tsx` / `page.tsx` (donde se edita una pieza): botón «Generar borrador» que abre un `Dialog` de `components/ui` (solo importarlo, no modificarlo) con proveedor (los que tienen key), modelo (texto, recordado en `localStorage`), «Indicaciones (opcional)», botón «Generar», estado «Generando…», vista del resultado y botones «Reemplazar texto», «Añadir al final» y «Descartar». Contractor y viewer no ven el botón.
- El texto generado se queda en la pantalla hasta que el usuario elige; si cierra el diálogo, se pierde (no se guarda en ningún sitio).

## Archivos propios

`lib/content/prompt.ts`, `app/espacio/contenido/**`, `tests/c5-*.test.ts`, `e2e/contenido-ia.spec.ts` (opcional: solo comprueba que el botón aparece para el owner y no para el lector; sin llamar a proveedores).

No toques: `lib/generacion/**` (de G2/O7; solo impórtalo), `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `package.json`.

## Fuera de alcance

Generar imágenes para la pieza, publicar en redes, programar publicaciones, varias variantes a la vez, historial de borradores, guardar el prompt.

## Criterios de aceptación (criterio de terminado)

Con una key guardada, el owner abre una pieza en `idea`, genera un borrador, pulsa «Reemplazar texto» y la pieza queda en `borrador` con ese cuerpo; la llamada aparece en el historial de uso de Generación. Sin key, el diálogo dice que primero guarde una. El lector no ve el botón. Lint, typecheck, test y build en verde; jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/c5-prompt.test.ts`: `buildDraftPrompt` por canal (Instagram pide hashtags, LinkedIn no), con y sin voz de marca, recorte de `notes` para no pasar de 8000; `cleanDraft` (comillas, espacios, recorte a 20000).
- `tests/c5-acciones.test.ts` (unitaria, con el cliente de Supabase simulado): `useDraft` con `replace` y `append`; pasa `idea` → `borrador` y no toca `revision`/`aprobado`; `generateDraft` traduce cada código de error fijo a su mensaje y nunca devuelve campos que no sean `text`/`error`.
