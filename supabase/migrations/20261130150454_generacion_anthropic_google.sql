-- G2 — Generación de texto con Anthropic (Claude) y Google (Gemini).
-- Solo create or replace de funciones existentes (conserva permisos).
-- La clave descifrada solo vive dentro de gen_request / gen_read_secret.

create or replace function private.gen_normalize_base_url(value text)
returns text language sql immutable set search_path = ''
as $$
  select case normalized
    when 'https://api.openai.com/v1' then normalized
    when 'https://api.groq.com/openai/v1' then normalized
    when 'https://openrouter.ai/api/v1' then normalized
    when 'https://api.x.ai/v1' then normalized
    when 'https://api.deepseek.com/v1' then normalized
    when 'https://api.anthropic.com/v1' then normalized
    when 'https://generativelanguage.googleapis.com/v1beta' then normalized
  end
  from (select regexp_replace(
    regexp_replace(btrim(value, E' \t\n\r'), '^https://([a-z.]+):443/', 'https://\1/'),
    '/+$', ''
  ) as normalized) as base;
$$;

create or replace function public.gen_save_api_key(p_workspace uuid, p_provider public.gen_provider, p_key text, p_base_url text)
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
  if p_provider not in ('openai_compatible', 'anthropic', 'google') then
    raise exception 'Proveedor no implementado' using errcode = '22023';
  end if;
  if v_key is null or char_length(v_key) not between 8 and 256 or v_key ~ '[[:space:][:cntrl:]]' then
    raise exception 'La clave debe tener entre 8 y 256 caracteres, sin espacios' using errcode = '22023';
  end if;

  if p_provider = 'anthropic' then
    v_url := 'https://api.anthropic.com/v1';
  elsif p_provider = 'google' then
    v_url := 'https://generativelanguage.googleapis.com/v1beta';
  else
    v_url := private.gen_normalize_base_url(coalesce(nullif(btrim(p_base_url, E' \t\n\r'), ''), 'https://api.openai.com/v1'));
    if v_url is null or char_length(p_base_url) > 300 then
      raise exception 'URL base no admitida' using errcode = '22023';
    end if;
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

create or replace function private.gen_request(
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
  v_headers extensions.http_header[];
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
  v_part jsonb;
  v_block jsonb;
begin
  if p_provider not in ('openai_compatible', 'anthropic', 'google') then
    return jsonb_build_object('error', 'unsupported_provider');
  end if;

  if p_provider in ('anthropic', 'google') and p_kind = 'image' then
    insert into public.gen_usage (workspace_id, credential_id, provider, model, kind, prompt_chars,
      input_tokens, output_tokens, units, status, error_code)
    values (p_workspace, p_credential.id, p_provider, coalesce(nullif(v_model, ''), '—'), 'image',
      coalesce(char_length(v_prompt), 0), null, null, null, 'error', 'unsupported_kind');
    return jsonb_build_object('error', 'unsupported_kind');
  end if;

  if v_model is null or char_length(v_model) not between 1 and 80 or v_model ~ '[[:cntrl:]]'
    or v_prompt is null or char_length(v_prompt) not between 1 and 8000
    or (p_key is not null and (position(p_key in v_model) > 0 or position(p_key in v_prompt) > 0))
    or (p_provider = 'google' and v_model !~ '^[A-Za-z0-9._-]{1,80}$')
    or (p_kind = 'image' and (p_size is null or p_size not in ('1024x1024', '1024x1536', '1536x1024'))) then
    return jsonb_build_object('error', 'invalid_request');
  end if;

  if p_key is null or v_base is null then
    v_error := 'credential_missing';
  else
    if p_provider = 'openai_compatible' then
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
      v_headers := array[extensions.http_header('Authorization', 'Bearer ' || p_key)];
    elsif p_provider = 'anthropic' then
      v_endpoint := '/messages';
      v_payload := jsonb_build_object(
        'model', v_model,
        'max_tokens', 2048,
        'messages', jsonb_build_array(jsonb_build_object('role', 'user', 'content', v_prompt))
      );
      v_headers := array[
        extensions.http_header('x-api-key', p_key),
        extensions.http_header('anthropic-version', '2023-06-01')
      ];
    else
      -- google: el modelo va en la ruta; jamás ?key= en la URL.
      v_endpoint := '/models/' || v_model || ':generateContent';
      v_payload := jsonb_build_object(
        'contents', jsonb_build_array(jsonb_build_object(
          'role', 'user',
          'parts', jsonb_build_array(jsonb_build_object('text', v_prompt))
        ))
      );
      v_headers := array[extensions.http_header('x-goog-api-key', p_key)];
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
        v_headers,
        'application/json', v_payload::text
      )::extensions.http_request);
      perform extensions.http_reset_curlopt();

      if v_reply.status < 200 or v_reply.status >= 300 then
        v_error := 'provider_rejected';
      else
        v_json := v_reply.content::jsonb;
        if p_provider = 'openai_compatible' then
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
        elsif p_provider = 'anthropic' then
          if coalesce(v_json ->> 'type', '') = 'error' then
            v_error := 'provider_rejected';
          else
            v_input := private.gen_usage_count(v_json #> '{usage,input_tokens}');
            v_output := private.gen_usage_count(v_json #> '{usage,output_tokens}');
            v_text := '';
            if jsonb_typeof(v_json -> 'content') = 'array' then
              for v_block in select value from jsonb_array_elements(v_json -> 'content')
              loop
                if coalesce(v_block ->> 'type', '') = 'text' and jsonb_typeof(v_block -> 'text') = 'string' then
                  v_text := v_text || (v_block ->> 'text');
                end if;
              end loop;
            end if;
            if length(btrim(v_text)) > 0 then
              v_result := jsonb_build_object('text', left(replace(v_text, p_key, '[oculto]'), 100000));
            else
              v_error := 'invalid_response';
            end if;
          end if;
        else
          -- google
          if v_json -> 'error' is not null and v_json -> 'error' <> 'null'::jsonb then
            v_error := 'provider_rejected';
          else
            v_input := private.gen_usage_count(v_json #> '{usageMetadata,promptTokenCount}');
            v_output := private.gen_usage_count(v_json #> '{usageMetadata,candidatesTokenCount}');
            v_text := '';
            if jsonb_typeof(v_json #> '{candidates,0,content,parts}') = 'array' then
              for v_part in select value from jsonb_array_elements(v_json #> '{candidates,0,content,parts}')
              loop
                if jsonb_typeof(v_part -> 'text') = 'string' then
                  v_text := v_text || (v_part ->> 'text');
                end if;
              end loop;
            end if;
            if length(btrim(v_text)) > 0 then
              v_result := jsonb_build_object('text', left(replace(v_text, p_key, '[oculto]'), 100000));
            else
              v_error := 'invalid_response';
            end if;
          end if;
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
