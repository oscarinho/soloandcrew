# N1b-fix — el dueño decide su propia propuesta

Contexto: en `public.decide_change_proposal` (migración `20261128160000_rls_por_rol.sql`, PR de N1b) la condición
`if v_member = v_proposed_by then raise exception 'Quien propone no puede decidir su propia propuesta'` también bloquea al dueño.
G4 dice que el owner aprueba todo. En una Company of One el dueño propone y decide solo.

Decisión ya tomada:
- Solo el owner puede decidir una propuesta propia. Employee, contractor y viewer siguen sin poder decidir la suya.
- No edites la migración de N1b. Crea una migración NUEVA con `supabase migration new owner_puede_decidir_propia`. Si el timestamp resultante no es mayor que el de la última migración que ya existe, renombra el archivo nuevo con un timestamp mayor.
- La migración nueva hace `create or replace function public.decide_change_proposal(p_proposal uuid, p_approve boolean)` con EXACTAMENTE la misma definición que hoy (cópiala de la migración de N1b: firma, `returns`, `security definer`, `set search_path = ''`, todo el cuerpo) cambiando SOLO la condición por `if v_member = v_proposed_by and v_role <> 'owner' then`, con un comentario que cite G4. Termina con `revoke all on function public.decide_change_proposal(uuid, boolean) from public, anon;` y `grant execute on function public.decide_change_proposal(uuid, boolean) to authenticated;`.
- No cambies políticas, seed, UI ni tests de otras tarjetas. Si añades una prueba, que sea unitaria sin base de datos.
- types.ts no cambia (misma firma).
