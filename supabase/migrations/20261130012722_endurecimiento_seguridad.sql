-- S1 — Endurecimiento de seguridad.
-- Toda función nueva de postgres nace sin execute para PUBLIC (y por tanto para anon y authenticated).
-- Desde aquí cada migración da GRANT EXECUTE explícito a authenticated cuando haga falta.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
-- Supabase da por defecto execute en public a authenticated: también se quita (GRANT explícito).
alter default privileges for role postgres in schema public revoke execute on functions from authenticated;

-- Función de trigger: no debe poder llamarse por RPC. Los triggers siguen funcionando.
revoke execute on function public.set_updated_at() from public, anon, authenticated;
