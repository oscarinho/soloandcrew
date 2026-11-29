create extension if not exists supabase_vault;
create extension if not exists http with schema extensions;

-- Las funciones internas pertenecen al rol de la extensión. Cerrar el
-- esquema impide a los clientes invocarlas o resolver sus relaciones.
revoke all on schema vault from public, anon, authenticated;
revoke all on table vault.secrets, vault.decrypted_secrets from public, anon, authenticated;
grant usage on schema vault to service_role;
grant select (id) on table vault.secrets to service_role;

create type public.gen_provider as enum ('openai_compatible', 'anthropic', 'xai', 'google', 'elevenlabs');
create type public.gen_kind as enum ('text', 'image');

-- pgsql-http sigue redirecciones y no permite fijar la resolución. Las bases
-- exactas son endpoints de API conocidos, sin rutas de redirección arbitrarias.
create function private.gen_normalize_base_url(value text)
returns text language sql immutable set search_path = ''
as $$
  select case normalized
    when 'https://api.openai.com/v1' then normalized
    when 'https://api.groq.com/openai/v1' then normalized
    when 'https://openrouter.ai/api/v1' then normalized
    when 'https://api.x.ai/v1' then normalized
    when 'https://api.deepseek.com/v1' then normalized
  end
  from (select regexp_replace(
    regexp_replace(btrim(value, E' \t\n\r'), '^https://([a-z.]+):443/', 'https://\1/'),
    '/+$', ''
  ) as normalized) as base;
$$;

revoke all on function private.gen_normalize_base_url(text) from public, anon;
grant execute on function private.gen_normalize_base_url(text) to authenticated, service_role;

create table public.gen_credential (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  provider public.gen_provider not null,
  base_url text not null default 'https://api.openai.com/v1' constraint gen_credential_base_url_check
    check (char_length(base_url) between 1 and 300 and (base_url = private.gen_normalize_base_url(base_url)) is true),
  key_last4 text not null constraint gen_credential_last4_check check (char_length(key_last4) = 4),
  vault_secret_id uuid not null unique,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, provider)
);

create table public.gen_output (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  kind public.gen_kind not null,
  provider public.gen_provider not null,
  model text not null constraint gen_output_model_check check (char_length(model) between 1 and 80),
  title text not null constraint gen_output_title_check check (char_length(title) between 1 and 200),
  body text not null default '',
  storage_path text unique,
  file_name text,
  mime_type text,
  media_asset_id uuid,
  generation_meta jsonb not null default '{}',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  constraint gen_output_path_check check (
    storage_path is null or (
      file_name is not null and char_length(file_name) between 1 and 150 and file_name !~ '[/[:cntrl:]]'
      and storage_path = workspace_id::text || '/' || id::text || '/' || file_name
    )
  ),
  constraint gen_output_image_check check (
    kind <> 'image' or (storage_path is not null and body = '' and mime_type in ('image/png', 'image/jpeg') and mime_type is not null)
  )
);

create table public.gen_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace (id) on delete cascade,
  credential_id uuid,
  provider public.gen_provider not null,
  model text not null constraint gen_usage_model_check check (char_length(model) between 1 and 80),
  kind public.gen_kind not null,
  prompt_chars integer not null constraint gen_usage_prompt_chars_check check (prompt_chars >= 0),
  input_tokens integer constraint gen_usage_input_tokens_check check (input_tokens >= 0),
  output_tokens integer constraint gen_usage_output_tokens_check check (output_tokens >= 0),
  units integer constraint gen_usage_units_check check (units >= 0),
  status text not null constraint gen_usage_status_check check (status in ('ok', 'error')),
  error_code text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  constraint gen_usage_credential_fkey foreign key (workspace_id, credential_id)
    references public.gen_credential (workspace_id, id) on delete set null (credential_id)
);

create index gen_output_workspace_created_idx on public.gen_output (workspace_id, created_at desc);
create index gen_usage_workspace_created_idx on public.gen_usage (workspace_id, created_at desc);
create index gen_usage_credential_idx on public.gen_usage (workspace_id, credential_id);

create trigger gen_credential_set_updated_at before update on public.gen_credential
  for each row execute function public.set_updated_at();
create trigger gen_output_set_updated_at before update on public.gen_output
  for each row execute function public.set_updated_at();

alter table public.gen_credential enable row level security;
alter table public.gen_output enable row level security;
alter table public.gen_usage enable row level security;

revoke all on table public.gen_credential, public.gen_output, public.gen_usage from public, anon, authenticated, service_role;
grant select on table public.gen_credential, public.gen_usage to authenticated;
grant select, insert, update, delete on table public.gen_output to authenticated;
grant select, insert, update, delete on table public.gen_credential, public.gen_output to service_role;
grant select, insert on table public.gen_usage to service_role;
revoke truncate, references, trigger, maintain on table public.gen_credential, public.gen_output, public.gen_usage from authenticated, service_role;

create policy gen_credential_select on public.gen_credential for select to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy gen_usage_select on public.gen_usage for select to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy gen_output_select on public.gen_output for select to authenticated
  using (public.can_access(workspace_id, 'project', id) and private.agent_allows(workspace_id, 'read'));
create policy gen_output_insert on public.gen_output for insert to authenticated
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy gen_output_update on public.gen_output for update to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent())
  with check (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());
create policy gen_output_delete on public.gen_output for delete to authenticated
  using (public.has_role(workspace_id, '{owner,employee}') and not private.is_agent());

create function private.gen_credential_audit(p_workspace uuid, p_id uuid, p_action text)
returns void language sql set search_path = ''
as $$
  insert into public.audit_event (workspace_id, actor_type, actor_user_id, membership_id, action, target_table, target_id)
  values (p_workspace, 'person', auth.uid(), private.my_membership_id(p_workspace), p_action, 'gen_credential', p_id);
$$;
revoke all on function private.gen_credential_audit(uuid, uuid, text) from public, anon, authenticated, service_role;

create function public.gen_save_api_key(p_workspace uuid, p_provider public.gen_provider, p_key text, p_base_url text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_key text := regexp_replace(p_key, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_url text;
  v_name text;
  v_secret uuid;
  v_id uuid;
  v_last4 text;
begin
  if not public.has_role(p_workspace, '{owner}') or private.is_agent() then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_provider is distinct from 'openai_compatible' then
    raise exception 'Proveedor no implementado' using errcode = '22023';
  end if;
  if v_key is null or char_length(v_key) not between 8 and 256 or v_key ~ '[[:space:][:cntrl:]]' then
    raise exception 'La clave debe tener entre 8 y 256 caracteres, sin espacios' using errcode = '22023';
  end if;

  v_url := private.gen_normalize_base_url(coalesce(nullif(btrim(p_base_url, E' \t\n\r'), ''), 'https://api.openai.com/v1'));
  if v_url is null or char_length(p_base_url) > 300 then
    raise exception 'URL base no admitida' using errcode = '22023';
  end if;

  v_last4 := right(v_key, 4);
  v_name := 'gen/' || p_workspace::text || '/' || p_provider::text;
  perform pg_advisory_xact_lock(hashtextextended(v_name, 0));
  begin
    select c.id, c.vault_secret_id into v_id, v_secret
      from public.gen_credential c where c.workspace_id = p_workspace and c.provider = p_provider for update;
    if found then
      perform vault.update_secret(v_secret, v_key);
      update public.gen_credential set base_url = v_url, key_last4 = v_last4 where id = v_id;
    else
      v_secret := vault.create_secret(v_key, v_name);
      insert into public.gen_credential (workspace_id, provider, base_url, key_last4, vault_secret_id)
      values (p_workspace, p_provider, v_url, v_last4, v_secret) returning id into v_id;
    end if;
    perform private.gen_credential_audit(p_workspace, v_id, 'gen.credential.save');
  exception when others then
    raise exception 'No se pudo guardar la clave' using errcode = 'P0001';
  end;
  return v_last4;
end;
$$;
revoke all on function public.gen_save_api_key(uuid, public.gen_provider, text, text) from public, anon, service_role;
grant execute on function public.gen_save_api_key(uuid, public.gen_provider, text, text) to authenticated;

create function public.gen_delete_api_key(p_workspace uuid, p_provider public.gen_provider)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.gen_credential;
begin
  if not public.has_role(p_workspace, '{owner}') or private.is_agent() then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gen/' || p_workspace::text || '/' || p_provider::text, 0));

  delete from public.gen_credential c where c.workspace_id = p_workspace and c.provider = p_provider returning * into v_row;
  if found then
    perform private.gen_credential_audit(p_workspace, v_row.id, 'gen.credential.delete');
  end if;
end;
$$;
revoke all on function public.gen_delete_api_key(uuid, public.gen_provider) from public, anon, service_role;
grant execute on function public.gen_delete_api_key(uuid, public.gen_provider) to authenticated;

-- También limpia Vault al borrar un workspace o al borrar la fila con service role.
create function private.gen_cleanup_secret()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from vault.secrets
    where id = old.vault_secret_id and name = 'gen/' || old.workspace_id::text || '/' || old.provider::text;
  return null;
end;
$$;
revoke all on function private.gen_cleanup_secret() from public, anon, authenticated, service_role;
create trigger gen_credential_cleanup_secret after delete on public.gen_credential
  for each row execute function private.gen_cleanup_secret();

create function private.gen_read_secret(p_workspace uuid, p_provider public.gen_provider)
returns text language sql stable security definer set search_path = ''
as $$
  select s.decrypted_secret
    from public.gen_credential c join vault.decrypted_secrets s on s.id = c.vault_secret_id
    where c.workspace_id = p_workspace and c.provider = p_provider
      and s.name = 'gen/' || p_workspace::text || '/' || p_provider::text;
$$;
revoke all on function private.gen_read_secret(uuid, public.gen_provider) from public, anon, authenticated, service_role;

create function private.gen_request_credential(p_workspace uuid, p_provider public.gen_provider)
returns public.gen_credential language plpgsql set search_path = ''
as $$
declare
  v_row public.gen_credential;
begin
  if not public.has_role(p_workspace, '{owner,employee}') or private.is_agent() then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  select * into v_row from public.gen_credential c
    where c.workspace_id = p_workspace and c.provider = p_provider for share;
  return v_row;
end;
$$;
revoke all on function private.gen_request_credential(uuid, public.gen_provider) from public, anon, authenticated, service_role;

create function private.gen_usage_count(value jsonb)
returns integer language sql immutable set search_path = ''
as $$
  select case when jsonb_typeof(value) = 'number' then
    case when value::numeric between 0 and 2147483647 and trunc(value::numeric) = value::numeric
      then value::numeric::integer
    end
  end;
$$;
revoke all on function private.gen_usage_count(jsonb) from public, anon, authenticated, service_role;

create function private.gen_request(
  p_workspace uuid, p_provider public.gen_provider, p_model text, p_prompt text,
  p_kind public.gen_kind, p_size text, p_credential public.gen_credential, p_key text
)
returns jsonb language plpgsql set search_path = ''
as $$
declare
  v_base text := private.gen_normalize_base_url(p_credential.base_url);
  v_model text := regexp_replace(p_model, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_prompt text := regexp_replace(p_prompt, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_payload jsonb;
  v_endpoint text;
  v_reply extensions.http_response;
  v_json jsonb;
  v_text text;
  v_b64 text;
  v_mime text;
  v_result jsonb;
  v_error text;
  v_input integer;
  v_output integer;
  v_units integer;
begin
  if p_provider is distinct from 'openai_compatible' then
    return jsonb_build_object('error', 'unsupported_provider');
  end if;
  if v_model is null or char_length(v_model) not between 1 and 80 or v_model ~ '[[:cntrl:]]'
    or v_prompt is null or char_length(v_prompt) not between 1 and 8000
    or (p_key is not null and (position(p_key in v_model) > 0 or position(p_key in v_prompt) > 0))
    or (p_kind = 'image' and (p_size is null or p_size not in ('1024x1024', '1024x1536', '1536x1024'))) then
    return jsonb_build_object('error', 'invalid_request');
  end if;

  if p_key is null or v_base is null then
    v_error := 'credential_missing';
  else
    if p_kind = 'text' then
      v_endpoint := '/chat/completions';
      v_payload := jsonb_build_object('model', v_model, 'messages', jsonb_build_array(jsonb_build_object('role', 'user', 'content', v_prompt)));
    else
      v_endpoint := '/images/generations';
      v_payload := jsonb_build_object('model', v_model, 'prompt', v_prompt, 'size', p_size, 'n', 1);
      if v_model not like 'gpt-image-%' and v_model <> 'chatgpt-image-latest' then
        v_payload := v_payload || '{"response_format":"b64_json"}'::jsonb;
      end if;
    end if;

    begin
      set local statement_timeout = '60s';
      perform extensions.http_reset_curlopt();
      if extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '10000') is not true
        or extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '55000') is not true then
        raise exception 'No se pudieron configurar los límites de la solicitud';
      end if;
      select * into v_reply from extensions.http(row(
        'POST', v_base || v_endpoint,
        array[extensions.http_header('Authorization', 'Bearer ' || p_key)],
        'application/json', v_payload::text
      )::extensions.http_request);
      perform extensions.http_reset_curlopt();

      -- El cuerpo de error del proveedor puede contener información sensible.
      if v_reply.status < 200 or v_reply.status >= 300 then
        v_error := 'provider_rejected';
      else
        v_json := v_reply.content::jsonb;
        if v_json -> 'error' is not null and v_json -> 'error' <> 'null'::jsonb then
          v_error := 'provider_rejected';
        else
          v_input := coalesce(private.gen_usage_count(v_json #> '{usage,prompt_tokens}'), private.gen_usage_count(v_json #> '{usage,input_tokens}'));
          v_output := coalesce(private.gen_usage_count(v_json #> '{usage,completion_tokens}'), private.gen_usage_count(v_json #> '{usage,output_tokens}'));
          v_units := coalesce(private.gen_usage_count(v_json #> '{usage,units}'), private.gen_usage_count(v_json #> '{usage,images}'));

          if p_kind = 'text' then
            v_text := v_json #>> '{choices,0,message,content}';
            if jsonb_typeof(v_json #> '{choices,0,message,content}') = 'string' and length(btrim(v_text)) > 0 then
              v_result := jsonb_build_object('text', left(replace(v_text, p_key, '[oculto]'), 100000));
            end if;
          else
            v_b64 := v_json #>> '{data,0,b64_json}';
            if jsonb_typeof(v_json #> '{data,0,b64_json}') = 'string'
              and length(v_b64) between 1 and 27962028
              and v_b64 ~ '^[A-Za-z0-9+/]+={0,2}$'
              and position(p_key in v_b64) = 0 then
              v_mime := case when left(v_b64, 4) = '/9j/' then 'image/jpeg' when left(v_b64, 11) = 'iVBORw0KGgo' then 'image/png' end;
              if v_mime is not null then
                v_result := jsonb_build_object('b64', v_b64, 'mime', v_mime);
              end if;
            end if;
          end if;
          if v_result is null then v_error := 'invalid_response'; end if;
        end if;
      end if;
    exception when others then
      perform extensions.http_reset_curlopt();
      v_error := 'provider_unavailable';
    end;
  end if;

  insert into public.gen_usage (workspace_id, credential_id, provider, model, kind, prompt_chars,
    input_tokens, output_tokens, units, status, error_code)
  values (p_workspace, p_credential.id, p_provider, v_model, p_kind, char_length(v_prompt),
    v_input, v_output, v_units, case when v_error is null then 'ok' else 'error' end, v_error);

  if v_error is not null then return jsonb_build_object('error', v_error); end if;
  return v_result;
end;
$$;
revoke all on function private.gen_request(uuid, public.gen_provider, text, text, public.gen_kind, text, public.gen_credential, text)
  from public, anon, authenticated, service_role;

create function public.gen_complete_text(p_workspace uuid, p_provider public.gen_provider, p_model text, p_prompt text)
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '60s'
as $$
declare
  v_credential public.gen_credential := private.gen_request_credential(p_workspace, p_provider);
begin
  return private.gen_request(p_workspace, p_provider, p_model, p_prompt, 'text', null,
    v_credential, private.gen_read_secret(p_workspace, p_provider));
end;
$$;
create function public.gen_complete_image(p_workspace uuid, p_provider public.gen_provider, p_model text, p_prompt text, p_size text)
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '60s'
as $$
declare
  v_credential public.gen_credential := private.gen_request_credential(p_workspace, p_provider);
begin
  return private.gen_request(p_workspace, p_provider, p_model, p_prompt, 'image', p_size,
    v_credential, private.gen_read_secret(p_workspace, p_provider));
end;
$$;
revoke all on function public.gen_complete_text(uuid, public.gen_provider, text, text),
  public.gen_complete_image(uuid, public.gen_provider, text, text, text) from public, anon, service_role;
grant execute on function public.gen_complete_text(uuid, public.gen_provider, text, text),
  public.gen_complete_image(uuid, public.gen_provider, text, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gen-output', 'gen-output', false, 20971520, array['image/png', 'image/jpeg'])
on conflict (id) do update set
  name = excluded.name, public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function private.gen_try_uuid(value text)
returns uuid language plpgsql immutable strict set search_path = ''
as $$
begin
  return value::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function private.gen_try_uuid(text) from public, anon;
grant execute on function private.gen_try_uuid(text) to authenticated;

create policy gen_objects_select on storage.objects for select to authenticated
  using (
    bucket_id = 'gen-output'
    and exists (select 1 from public.gen_output g where g.storage_path = objects.name and g.media_asset_id is null)
  );
create policy gen_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gen-output'
    and public.has_role(private.gen_try_uuid((storage.foldername(name))[1]), '{owner,employee}') and not private.is_agent());
create policy gen_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gen-output'
    and public.has_role(private.gen_try_uuid((storage.foldername(name))[1]), '{owner,employee}') and not private.is_agent());

-- O7 podrá agregar una FK cuando X1 y G1 estén fusionadas. El SQL dinámico
-- conserva las RLS del usuario y permite que esta migración se aplique sola.
create function public.gen_record_image(
  p_workspace uuid, p_id uuid, p_model text, p_title text, p_mime text, p_bytes integer, p_meta jsonb
)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  v_library regclass := to_regclass('public.media_asset');
  v_filename text := case p_mime when 'image/png' then 'imagen.png' when 'image/jpeg' then 'imagen.jpg' end;
  v_path text := p_workspace::text || '/' || p_id::text || '/' || v_filename;
begin
  if v_filename is null or p_bytes is null or p_bytes not between 1 and 20971520 then
    raise exception 'Imagen no válida' using errcode = '22023';
  end if;
  insert into public.gen_output (id, workspace_id, kind, provider, model, title, file_name,
    storage_path, mime_type, media_asset_id, generation_meta)
  values (p_id, p_workspace, 'image', 'openai_compatible', p_model, p_title, v_filename,
    v_path, p_mime, case when v_library is not null then p_id end, p_meta);

  if v_library is not null then
    execute format('insert into %s
      (id, workspace_id, kind, origin, title, file_name, storage_path, mime_type, size_bytes, generation_meta)
      values ($1, $2, ''image'', ''generated'', $3, $4, $5, $6, $7, $8)', v_library)
      using p_id, p_workspace, p_title, v_filename, v_path, p_mime, p_bytes, p_meta;
    return 'media-library';
  end if;
  return 'gen-output';
end;
$$;

create function public.gen_discard_image(p_workspace uuid, p_id uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_removed public.gen_output;
  v_library regclass := to_regclass('public.media_asset');
begin
  delete from public.gen_output where workspace_id = p_workspace and id = p_id and kind = 'image' returning * into v_removed;
  if v_removed.media_asset_id is not null and v_library is not null then
    execute format('delete from %s where workspace_id = $1 and id = $2 and storage_path = $3 and origin = ''generated''', v_library)
      using p_workspace, v_removed.media_asset_id, v_removed.storage_path;
  end if;
end;
$$;

create function public.gen_retitle_output(p_workspace uuid, p_id uuid, p_title text)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  v_output public.gen_output;
  v_library regclass := to_regclass('public.media_asset');
begin
  update public.gen_output set title = p_title where workspace_id = p_workspace and id = p_id returning * into v_output;
  if not found then return false; end if;
  if v_output.media_asset_id is not null and v_library is not null then
    execute format('update %s set title = $1
      where workspace_id = $2 and id = $3 and storage_path = $4 and origin = ''generated''', v_library)
      using p_title, p_workspace, v_output.media_asset_id, v_output.storage_path;
  end if;
  return true;
end;
$$;

revoke all on function public.gen_record_image(uuid, uuid, text, text, text, integer, jsonb),
  public.gen_discard_image(uuid, uuid), public.gen_retitle_output(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.gen_record_image(uuid, uuid, text, text, text, integer, jsonb),
  public.gen_discard_image(uuid, uuid), public.gen_retitle_output(uuid, uuid, text) to authenticated;
