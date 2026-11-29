# S1 — Endurecimiento de seguridad (base de datos, redirecciones y caché)

- Módulo: Núcleo (seguridad)
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Rama: `card/S1-endurecimiento-seguridad` · PR: `[S1] Endurecimiento de seguridad`
- Depende de: nada en lo funcional. En la cola va justo después de O7 y antes de T1, para que la prueba de privilegios vigile las migraciones de N5, G2, Z2 y M2.
- Migración: nueva. Créala con `npx supabase migration new endurecimiento_seguridad` y **no la renombres**: el CLI le pone la hora UTC actual. Comprueba que su prefijo es mayor que el de la última migración de la base (`ls supabase/migrations | tail -1`); si no lo es, renómbrala a ese prefijo más un minuto. Nunca uses fechas futuras.
- Te necesita: fusionar y después, en `main` actualizado, `npx supabase db push --remote --dry-run` y, si solo lista esta migración, `npx supabase db push --remote` (sin `--include-all`).

## Contexto (verificado el 29 nov 2026 sobre `origin/main` 2978edc y Supabase local)

- Ninguna RPC devuelve una clave de IA: `private.gen_read_secret` no es ejecutable por `anon` ni `authenticated` y `private` no está expuesto en el Data API. Probado con JWT de empleado, freelancer y lector. Hay que dejarlo **vigilado por una prueba** para que no cambie.
- Todas las funciones de `public` revocan `execute` a `anon` a mano, salvo las `mcp_*` (a propósito: el token es la credencial) y `public.set_updated_at()`, que es de trigger y hoy `anon` puede invocar.
- Una función nueva creada por `postgres` en `public` nace con `execute` para `PUBLIC` (por tanto para `anon`). Si una migración futura olvida el `revoke`, queda abierta. No hay ninguna prueba que lo detecte.
- `safeNextPath` (`lib/auth/redirect.ts`) ya bloquea `//`, `/\`, esquemas y controles, pero no compara origen ni rechaza `\` en medio de la ruta.
- No hay ninguna directiva `'use cache'` en el repo; con `cacheComponents: true` los datos por usuario no se cachean entre usuarios (probado con dueño y lector intercalados en `/espacio` y `/espacio/tareas`). Hay que impedir que alguien añada `'use cache'` sin pensarlo.

## Alcance

1. **Migración** (`supabase/migrations/<timestamp>_endurecimiento_seguridad.sql`), exactamente esto o equivalente:
   ```sql
   -- Toda función nueva de postgres nace sin execute para PUBLIC (y por tanto para anon y authenticated).
   -- Desde aquí cada migración da GRANT EXECUTE explícito a authenticated cuando haga falta.
   alter default privileges for role postgres revoke execute on functions from public;
   alter default privileges for role postgres in schema public revoke execute on functions from anon;
   -- Función de trigger: no debe poder llamarse por RPC. Los triggers siguen funcionando.
   revoke execute on function public.set_updated_at() from public, anon, authenticated;
   ```
   No cambies ninguna otra función ni política. No toques `extensions.*`: las funciones de `pgsql-http` son de `supabase_admin` y `postgres` no puede revocarlas; quedan fuera del Data API porque `extensions` no está en los esquemas expuestos.
2. **Prueba de privilegios en SQL (pgTAP)**: nuevo `supabase/tests/privilegios.sql` con el contenido del Anexo A (puedes añadir casos, no quitar). En `.github/workflows/ci.yml`, job `db`, añade **después** del paso `Lint SQL functions` un paso:
   ```yaml
         - name: Privilegios (pgTAP)
           run: supabase test db
   ```
   No cambies nada más del workflow.
3. **Rol vigente en MCP**: en `tests/s1-mcp-rol.test.ts` (estilo `tests/m1a-tokens.test.ts`, `describe.skipIf` sin `SUPABASE_TEST_*`, datos propios con ids únicos): un token de un `employee` ve la oportunidad sin empresa asignada en `mcp_list_follow_ups`/`mcp_get_context`; tras bajar su membresía a `viewer` con service role, la siguiente llamada con el mismo token ya no la ve y `mcp_get_context` devuelve `role = 'viewer'`; tras `status = 'revoked'`, falla con `28000`. No cambies las funciones `mcp_*` (ya comprueban membresía activa y rol en cada llamada); si la prueba falla, arréglalo en la migración de S1 con `create or replace` y explícalo en el PR.
4. **`next` robusto** en `lib/auth/redirect.ts` (misma firma `safeNextPath(next): string`, sigue devolviendo `/espacio` por defecto):
   - rechaza: vacío, más de 2048 caracteres, que no empiece por `/`, que empiece por `//` o `/\`, cualquier `\`, caracteres de control o espacios en blanco (incluidos `\t`, `\n`, `\u00a0`, `\u3000`), y lo que al decodificar una vez (`decodeURIComponent` en `try`) empiece por `//` o `/\`;
   - resuelve con `new URL(next, "https://soloandcrew.invalid")`, exige que el `origin` sea ese mismo y devuelve `pathname + search + hash` del resultado.
   - `app/auth/callback/route.ts` ya hace `new URL(next, request.url)`: déjalo así. `app/espacio/tareas/actions.ts` usa `safeNextPath` para `redirect(path)`: no cambies el llamador.
   - `tests/s1-redirect.test.ts`: `//evil.com`, `/\evil.com`, `/%2F%2Fevil.com`, `/%5Cevil.com`, `%2F%2Fevil.com`, `https://evil.com`, `javascript:alert(1)`, ` /evil.com`, `/\t/evil.com`, `/espacio/../\evil.com`, `/\u3000/evil.com`, cadena de 3000 caracteres → `/espacio`; `/espacio/tareas?x=1#a` y `/espacio/personas/abc` se conservan; y para cada salida, `new URL(salida, "https://soloandcrew.vercel.app").origin === "https://soloandcrew.vercel.app"`.
5. **Caché por usuario**: `tests/s1-sin-use-cache.test.ts` recorre `app/**` y `lib/**` (`node:fs`, sin dependencias) y falla si algún `.ts`/`.tsx` contiene la directiva `'use cache'` o `"use cache"` (o `unstable_cache`). El mensaje de error dice: «Datos por usuario: no uses 'use cache' sin una spec que defina la llave por usuario y workspace».
6. **AGENTS.md**: en la sección de Supabase añade tres líneas: (a) toda función nueva necesita `GRANT EXECUTE` explícito a `authenticated` (desde S1 nacen sin permisos) y nunca a `anon` salvo `mcp_*` por token, que debe añadirse a la lista de `supabase/tests/privilegios.sql`; (b) `security definer` siempre con `set search_path = ''` y comprobación de membresía activa y rol dentro de la función; (c) migraciones con el timestamp que pone `supabase migration new`, sin fechas futuras, y `db push` sin `--include-all`.

## Archivos propios

`supabase/migrations/<timestamp>_endurecimiento_seguridad.sql`, `supabase/tests/privilegios.sql`, `.github/workflows/ci.yml` (solo el paso nuevo del job `db`), `lib/auth/redirect.ts`, `tests/s1-*.test.ts`, `AGENTS.md` (solo las tres líneas), `lib/supabase/types.ts` (solo si el generador lo cambia; no debería).

No toques: `app/globals.css`, `app/layout.tsx`, `components/ui/**`, `components/shell/**`, `app/espacio/nav.tsx`, `lib/nav.ts`, `next.config.ts`, `package.json`, `package-lock.json`, `supabase/seed.sql`, migraciones existentes, funciones `mcp_*` y `gen_*` (salvo lo del punto 3 si la prueba falla).

## Fuera de alcance

Límites de uso y coste en Generación (A6, tarjeta aparte), validar el contenido real de las subidas y SVG en `brand-assets` (A5, decisión de Óscar), staging de Supabase y URLs de redirección de Auth (C5, configuración en la nube), aislar a los agentes (C3), job de CI que aplique migraciones (C4).

## Criterios de aceptación (criterio de terminado)

`supabase db reset && supabase test db` en local pasa los 7 casos del Anexo A. Una función nueva de prueba en `public` sin `grant` no es ejecutable por `anon` ni `authenticated`. `set_updated_at` sigue actualizando `updated_at` (las pruebas existentes pasan). `safeNextPath` cumple la tabla del punto 4. Lint, typecheck, test y build en verde; jobs `check` y `db` en verde (con el paso pgTAP nuevo).

## Pruebas obligatorias

- `supabase/tests/privilegios.sql` (Anexo A) en el job `db`.
- `tests/s1-mcp-rol.test.ts`, `tests/s1-redirect.test.ts`, `tests/s1-sin-use-cache.test.ts`.

## Anexo A — `supabase/tests/privilegios.sql`

Probado contra el Supabase local de `2978edc`: sin la migración fallan los casos 1, 6 y 7; con la migración pasan los 7.

```sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- Lista de funciones de public que anon puede ejecutar a propósito (credencial = token).
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in ('mcp_get_today', 'mcp_list_follow_ups', 'mcp_get_context')),
  '{}'::text[],
  'anon solo ejecuta en public las mcp_* de lectura por token');

select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and not ('search_path=""' = any (coalesce(p.proconfig, '{}')))),
  '{}'::text[],
  'toda función security definer de public/private fija search_path vacío');

select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname not in ('vault', 'pg_catalog', 'information_schema')
      and p.prosrc ilike '%decrypted_secret%'
      and (has_function_privilege('anon', p.oid, 'execute')
           or has_function_privilege('authenticated', p.oid, 'execute'))),
  '{}'::text[],
  'ninguna función que lea vault.decrypted_secrets es ejecutable por anon o authenticated');

select ok(not has_table_privilege('anon', 'vault.decrypted_secrets', 'select')
      and not has_table_privilege('authenticated', 'vault.decrypted_secrets', 'select'),
  'anon y authenticated no leen vault.decrypted_secrets');

select ok(not has_schema_privilege('anon', 'private', 'usage'), 'anon no usa el esquema private');

create function public.s1_probe() returns int language sql set search_path = '' as 'select 1';
select ok(not has_function_privilege('anon', 'public.s1_probe()', 'execute'),
  'una función nueva en public nace sin execute para anon');
select ok(not has_function_privilege('authenticated', 'public.s1_probe()', 'execute'),
  'una función nueva en public nace sin execute para authenticated (GRANT explícito)');

select * from finish();
rollback;
```
