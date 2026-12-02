set search_path = '';

alter table public.doc
  add column import_key text constraint doc_import_key_len check (char_length(import_key) between 1 and 512);

create unique index doc_import_key_uq on public.doc (workspace_id, import_key) where import_key is not null;
