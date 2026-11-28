# Checklist de revisión (la usa la sesión de revisión de cada tarjeta)

Severidad: BLOQUEANTE (no se puede fusionar), IMPORTANTE (se corrige antes del PR), MENOR (se anota, no se corrige).

1. Spec: cumple el objetivo y el "Criterio de terminado" de `docs/specs/<ID>-*.md` y de G4 si aplica. No hace nada que la spec excluya. No toca archivos que la spec no nombra.
2. Migraciones: solo archivos NUEVOS en `supabase/migrations/` (comprueba con `git diff --name-status origin/<base>...HEAD -- supabase/migrations`: nada en estado M o D). Timestamp mayor que el de la última migración. Sin operaciones destructivas innecesarias (drop, truncate, delete masivo, cambio de tipo). Ningún dato de prueba en migraciones: solo en `supabase/seed.sql`. Nadie aplica migraciones a la nube (`supabase link` / `db push`): eso lo hace Óscar tras fusionar.
3. RLS y G4: toda tabla nueva con RLS activado y políticas según `docs/specs/G4-matriz-permisos.md`. Cada política con USING y, si escribe, WITH CHECK. Nada de `using (true)` ni políticas `to public`. Se usan `is_member`, `has_role`, `can_access`. Un agente nunca puede más que su miembro ni que su concesión.
4. Grants: supabase no expone tablas nuevas por defecto. Cada tabla, función o secuencia nueva lleva GRANT explícito solo a los roles que lo necesitan. `anon` no recibe nada sin justificación. `audit_event` solo SELECT para el cliente. Funciones nuevas: `revoke ... from public, anon` y `grant execute` solo a `authenticated`.
5. SECURITY DEFINER: `set search_path = ''`, objetos calificados con esquema, `auth.uid()` validado dentro, sin SQL dinámico por concatenación, helpers en el esquema `private`.
6. Company of One: el dueño debe poder operar SOLO, sin otro miembro y sin service role: crear su workspace, proponer y decidir sus propias propuestas, invitar, delegar, revocar. Ninguna regla puede dejar al dueño bloqueado (por ejemplo, no poder aprobar lo suyo o perder el último owner). Los límites de G4 siguen valiendo para empleados, contractors y viewers.
7. Secretos: ninguna llave, token o service role en código, tests, logs o PR. En el cliente solo `NEXT_PUBLIC_SUPABASE_URL` y la anon/publishable key.
8. App: acciones y rutas llaman a Supabase con la sesión del usuario (RLS aplica), validan la entrada y no devuelven detalles internos del error. El cliente nunca escribe `audit_event`. Cobros y pagos no se delegan. Nada se envía ni publica sin aprobación.
9. Pruebas y CI: hay prueba para lo nuevo; lint, typecheck, test y build pasan; `lib/supabase/types.ts` coincide con el esquema (lo verifica el job db de CI).
10. Alcance: sin refactors ajenos, sin reformatear archivos que no son de la tarjeta, sin dependencias nuevas sin motivo.
