# F1 — Arreglos de los fallos que encontró la suite E2E

- Módulo: Calidad
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: T1 (la suite `e2e/` tiene que estar en la base: esta tarjeta quita dos `test.fail`). En la cola va después de O7 y T1.
- Migración: ninguna. No crees ni edites archivos en `supabase/migrations/`, ni `lib/supabase/types.ts`, ni `supabase/seed.sql`.
- Te necesita: solo fusionar. Sin `db push`.

## Objetivo

Cerrar los fallos reales que documentó la corrida E2E del 29 nov 2026: el login pierde la sección pedida, el lector ve botones que no puede usar, el servidor llena el log con el aviso de `Date.now()` en el prerender y Aprobaciones enseña ids crudos.

## Alcance

1. **`?next` conserva la sección pedida.** Hoy `app/espacio/layout.tsx` redirige con `next=/espacio` fijo. Haz que, sin sesión, `/espacio/<lo-que-sea>?<query>` mande a `/login?next=<ruta+query codificada>`. Elige una de estas dos vías y justifícala en el PR:
   - en `lib/supabase/proxy.ts` (`updateSession`), si no hay usuario y la ruta empieza por `/espacio`, responder con redirect a `/login?next=…` copiando las cookies de la respuesta; o
   - pasar la ruta pedida al layout (por ejemplo, una cabecera `x-pathname` puesta en el proxy y leída con `headers()`).
   El destino sigue pasando por `safeNextPath` de `lib/auth/redirect.ts` (S1 ya lo endureció: compara origen y rechaza `\`, espacios y `//` codificado; no lo debilites ni lo dupliques). Mantén el redirect del layout como respaldo.
2. **El lector no ve Aprobar/Rechazar.** En `app/aprobaciones/page.tsx`, muestra el formulario de decisión solo si el usuario puede decidir esa propuesta: owner del workspace, o miembro con `approval_delegation` vigente para ese `proposal_type` (lee las tablas con la sesión del usuario; RLS ya filtra). Para el resto, en lugar de los botones, el texto «Solo lectura: no puedes decidir esta propuesta.». El servidor (`decide_change_proposal`) sigue siendo la barrera real; no lo cambies.
3. **Aprobaciones sin ids crudos.** Nuevo `lib/approvals/labels.ts` (puro, probado):
   - `proposalTypeLabel(type)`: etiqueta en español para los tipos conocidos (los que existan en `supabase/seed.sql` y en el código) y, si no se conoce, el tipo con la primera letra en mayúscula y `.`/`_` como espacios.
   - `resourceTypeLabel('client' | 'project')`: «Cliente» / «Proyecto».
   - `actorLabel(actor_type)`: «Persona» / «Agente».
   En la página, resuelve el nombre del recurso con una consulta por lote: `client` → `company.name`; `project` → el título del recurso en `board`, `whiteboard`, `design` o `doc` si existe (busca por id en cada tabla con `.in('id', ids)`; RLS filtra). Si no se encuentra, «(sin nombre)». No muestres `resource_id.slice(0, 8)` ni `target_id.slice(0, 8)`. Fechas con `toLocaleString("es")` como ahora.
4. **Aviso `Date.now()` en el prerender.** El log de la corrida mostraba `Route "/espacio…": Next.js encountered the unstable value Date.now() while prerendering` en 18 rutas (sale de `supabase.auth` → `_loadSession` dentro de rutas con `cacheComponents`). Arréglalo en un solo sitio: por ejemplo `await connection()` (de `next/server`) al principio de un helper de render que use `createClient` en Server Components (p. ej. `lib/supabase/server.ts` o un `getSessionUser()` nuevo en `lib/auth/`). No quites `cacheComponents` de `next.config.ts` ni toques `next.config.ts`. Comprueba que Server Actions y route handlers siguen funcionando.
5. **Datos por usuario sin cruzarse (revisión C6):** nuevo `e2e/cache-usuarios.spec.ts`: crea con service role dos tareas para hoy, una asignada solo al dueño y otra al lector, con títulos únicos; pide `/espacio` y `/espacio/tareas` intercalando dueño y lector (al menos 3 veces cada uno, en paralelo) y comprueba que el lector nunca ve la del dueño. Bórralas al final. Repite la prueba después del arreglo 4 (`connection()`).
6. **E2E:** en `e2e/publico.spec.ts` y `e2e/permisos.spec.ts` quita los dos `test.fail(...)` y sus comentarios de «bug conocido»: ahora deben pasar como pruebas normales. Añade en `e2e/aprobaciones.spec.ts` una aserción de que la bandeja del dueño no contiene el patrón de id crudo (`/\b(client|project) [0-9a-f]{8}\b/`).

## Archivos propios

`app/espacio/layout.tsx`, `lib/supabase/proxy.ts`, `lib/supabase/server.ts` (solo si eliges ahí el arreglo 4), `lib/auth/*` (nuevo helper si hace falta), `app/aprobaciones/page.tsx`, `lib/approvals/labels.ts`, `tests/f1-*.test.ts`, `e2e/publico.spec.ts`, `e2e/permisos.spec.ts`, `e2e/aprobaciones.spec.ts`, `e2e/cache-usuarios.spec.ts`.

No toques (PR #33 del tema Lienzo abierto y O7): `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `app/espacio/tareas/ui.tsx`, `next.config.ts`, `package.json`, `package-lock.json`, `.github/workflows/ci.yml`.

## Fuera de alcance

«Hecha» partido en dos líneas y barra lateral corta (los arregla #33), cambiar `decide_change_proposal` o RLS, nuevos tipos de propuesta, rediseño de Aprobaciones, mover `/aprobaciones` dentro de `/espacio`.

## Criterios de aceptación (criterio de terminado)

Sin sesión, `/espacio/tareas` lleva a `/login?next=%2Fespacio%2Ftareas` y tras entrar se llega a Tareas. El lector en `/aprobaciones` ve las propuestas sin botones. La bandeja muestra «Cliente · Acme» o «Proyecto · <título>» en vez de ids. `npm run build && npm run start` y recorrer `/espacio` y `/aprobaciones` con sesión no imprime el aviso de `Date.now()`. Lint, typecheck, test y build en verde; jobs `check` y `db` en verde; en el job `e2e` todas las pruebas (las 17 de T1 más `cache-usuarios`) pasan sin `test.fail`.

## Pruebas obligatorias

- `tests/f1-labels.test.ts`: `proposalTypeLabel` (conocido, desconocido, con `.` y `_`), `resourceTypeLabel`, `actorLabel`.
- `tests/f1-next.test.ts`: la función que arma la URL de login con `next` (ruta con query, ruta con caracteres raros, `//evil.com`, `/\evil.com`, `/%2F%2Fevil.com`, `https://evil.com`, `javascript:` → `/espacio`). Si la lógica vive en el proxy, extráela a una función pura en `lib/auth/` y pruébala ahí.
- Si decides qué usuario puede decidir con una función pura (`canDecide(role, delegations, proposalType)`), pruébala: owner sí, viewer no, employee con delegación sí, contractor sin delegación no.
- E2E: las dos pruebas antes marcadas con `test.fail` pasan.
