# G2 — Generación de texto con Anthropic (Claude) y Google (Gemini)

- Módulo: Generación con IA
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: O7 (O7 toca `lib/generacion/library.ts` y la FK de `gen_output`; esta tarjeta va encima). No depende de F1 ni de N5 en lo funcional; en la cola va después de N5.
- Migración: nueva. Créala con `npx supabase migration new generacion_anthropic_google` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras (desde S1, revisión C4).
- Te necesita: fusionar y después `npx supabase db push --remote --dry-run` y luego `npx supabase db push --remote` (sin `--include-all`). Para probar en la nube, pegar tu propia key de Anthropic o de Google en Generación.

## Objetivo

Hoy G1 solo habla con endpoints compatibles con OpenAI (OpenAI, Groq, OpenRouter, xAI y DeepSeek ya están en la lista). Los adaptadores `anthropic` y `google` son stubs y `gen_save_api_key` / `private.gen_request` devuelven «Proveedor no implementado». Esta tarjeta permite que cada usuario pegue su key de Anthropic o de Google y genere **texto** con ellas, con las mismas garantías de G1 (la key vive en Vault, nunca vuelve al navegador ni a logs).

## Alcance

- Desde S1 toda función nueva nace **sin** `execute`: da `grant execute … to authenticated` explícito a cada función que llame la app o una política RLS (también a los helpers de `private` usados en políticas), y nunca a `anon`. El job `db` corre `supabase test db` (`supabase/tests/privilegios.sql`) y falla si una función de `public` queda ejecutable por `anon` o si una `security definer` no fija `search_path = ''`.

Migración nueva (solo `create or replace` de funciones existentes; no edites `20261128173000_generacion_ia.sql`). `create or replace` conserva los permisos actuales: no añadas `grant` a `anon` ni hagas pública ninguna función que lea `vault.decrypted_secrets` (la prueba pgTAP de S1 lo comprueba). La clave descifrada solo vive dentro de `private.gen_request`/`gen_read_secret`; ninguna salida, error ni fila de `gen_usage` la contiene:

- `private.gen_normalize_base_url`: añade a la lista exacta `https://api.anthropic.com/v1` y `https://generativelanguage.googleapis.com/v1beta`. Mismo resto.
- `public.gen_save_api_key`: acepta `openai_compatible`, `anthropic` y `google` (sigue rechazando `xai` como proveedor aparte —xAI ya va por `openai_compatible`— y `elevenlabs`). Para `anthropic` fuerza `base_url = 'https://api.anthropic.com/v1'` y para `google` `https://generativelanguage.googleapis.com/v1beta`, ignorando `p_base_url`. Mismas validaciones de key, Vault y last4.
- `private.gen_request`: rama por proveedor, solo para `p_kind = 'text'` (para `image` con `anthropic`/`google` devuelve `{"error":"unsupported_kind"}` y registra uso con ese `error_code`):
  - **anthropic**: `POST {base}/messages`, cabeceras `x-api-key: <key>` y `anthropic-version: 2023-06-01`, cuerpo `{"model": m, "max_tokens": 2048, "messages": [{"role":"user","content": prompt}]}`. Texto = concatenación de los bloques de `content` con `type = 'text'`. Uso: `usage.input_tokens` / `usage.output_tokens` (la extracción actual ya los lee).
  - **google**: `POST {base}/models/{model}:generateContent`, cabecera `x-goog-api-key: <key>` (nunca `?key=` en la URL), cuerpo `{"contents":[{"role":"user","parts":[{"text": prompt}]}]}`. Texto = concatenación de `candidates[0].content.parts[*].text`. Uso: `usageMetadata.promptTokenCount` / `usageMetadata.candidatesTokenCount`.
  - Como el modelo de Google va en la ruta, para `google` exige `model ~ '^[A-Za-z0-9._-]{1,80}$'`; si no, `invalid_request`.
  - Conserva exactamente: timeouts (`statement_timeout`, `CURLOPT_*`), `http_reset_curlopt`, recorte a 100000 caracteres, `replace(texto, key, '[oculto]')`, errores de proveedor como códigos fijos (`provider_rejected`, `provider_unavailable`, `invalid_response`, `credential_missing`), y el insert en `gen_usage`. `openai_compatible` se comporta igual que hoy.
- `lib/supabase/types.ts` solo si cambia algo del esquema (no debería).

Código:

- `lib/generacion/providers/anthropic.ts` y `google.ts`: adaptadores puros (`supports.text: true`, `image: false`) que construyen la misma petición que la SQL y parsean la respuesta (texto, uso, error). Quita esos dos de `stubs.ts` (quedan `xai` y `elevenlabs`) y regístralos donde hoy se registra el adaptador OpenAI-compatible.
- `lib/generacion/base-url.ts`: misma lista que la SQL (las dos tienen que coincidir; hay prueba).
- `app/espacio/generacion/actions.ts` y `controls.tsx` / `page.tsx`: hoy `provider` está fijo a `"openai_compatible"`. Añade un selector de proveedor en la sección de la key («Compatible con OpenAI», «Anthropic (Claude)», «Google (Gemini)»), una key por proveedor (la tabla ya es `unique (workspace_id, provider)`), last4 por proveedor, y en el formulario de generar texto un selector de proveedor entre los que tienen key. El campo «URL base» solo aparece para «Compatible con OpenAI». Generar imagen sigue solo con «Compatible con OpenAI».
- Texto de ayuda en la pantalla: ejemplos de modelo como sugerencia editable, sin prometer precios ni nombres que no puedas comprobar (el usuario escribe el modelo).

## Archivos propios

`supabase/migrations/<timestamp>_generacion_anthropic_google.sql`, `lib/generacion/providers/**`, `lib/generacion/base-url.ts`, `lib/generacion/route.ts` y `lib/generacion/input.ts` (solo si hace falta aceptar el proveedor), `app/espacio/generacion/**`, `tests/g2-*.test.ts`, `lib/supabase/types.ts` (solo si cambia).

No toques: `lib/generacion/library.ts` (es de O7), `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `package.json` (sin dependencias nuevas; no uses los SDK de los proveedores).

## Fuera de alcance

Imagen, audio o voz con Anthropic/Google/ElevenLabs; streaming; elegir `max_tokens` o temperatura; precios o costos; proveedor `xai` separado; replicar voz o avatar.

## Criterios de aceptación (criterio de terminado)

El owner pega una key de Anthropic y otra de Google, ve el last4 de cada una al recargar, genera un texto con cada proveedor y ve las llamadas en el historial de uso con tokens. Una key mala da «El proveedor rechazó la solicitud» sin filtrar la key. La ruta OpenAI-compatible sigue igual (sus pruebas de G1 en verde). Lint, typecheck, test y build en verde; jobs `check` y `db` en verde.

## Pruebas obligatorias

- `tests/g2-providers-unit.test.ts` con fixtures JSON: Anthropic (petición: URL, cabeceras, cuerpo; respuesta con dos bloques de texto; respuesta con `{"type":"error",...}`; sin `usage`), Google (petición con `x-goog-api-key` y sin `key=` en la URL; respuesta con varias `parts`; sin `candidates`; modelo con `/` o `?` rechazado).
- `tests/g2-base-url.test.ts`: la lista de `base-url.ts` y la de la migración coinciden (lee el `.sql` como texto).
- `tests/g2-generacion.test.ts` al estilo de `tests/g1-generacion.test.ts` (sin red, `describe.skipIf` sin `SUPABASE_TEST_*`): `gen_save_api_key` acepta `anthropic` y `google` y fuerza su `base_url`; rechaza `elevenlabs`; employee/contractor/viewer/agente no guardan keys; `gen_complete_image` con `anthropic` devuelve `unsupported_kind` y deja fila en `gen_usage`. No hagas llamadas reales: sin key real, `gen_complete_text` devuelve `credential_missing` o `provider_*`, nunca la key.
