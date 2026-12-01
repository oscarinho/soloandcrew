-- S1 — Privilegios de funciones y secretos (pgTAP). Corre con `supabase test db` en el job db de CI.
-- Si añades una mcp_* por token, añádela también a la lista del primer caso.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- Lista de funciones de public que anon puede ejecutar a propósito (credencial = token).
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in ('mcp_get_today', 'mcp_list_follow_ups', 'mcp_get_context',
                            'mcp_list_companies', 'mcp_propose_task',
                            'mcp_create_task', 'mcp_create_content_draft', 'mcp_capture_idea')),
  '{}'::text[],
  'anon solo ejecuta en public las mcp_* autorizadas por token');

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
