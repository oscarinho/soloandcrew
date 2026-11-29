-- O7: conecta Generación (G1) con la Biblioteca (X1).
-- gen_output.media_asset_id ya existía sin FK porque G1 podía aplicarse sin X1.
-- public.gen_record_image inserta primero gen_output y después media_asset dentro de la
-- misma transacción, por eso la FK es diferible (se comprueba al confirmar).
-- Al borrar el medio en la Biblioteca (que también borra el archivo de Storage), la ficha
-- de la generación se borra en cascada: sin archivo no tiene nada que mostrar.

-- Fichas antiguas que apunten a un medio ya borrado: se desvinculan en lugar de borrarse.
update public.gen_output g
set media_asset_id = null
where g.media_asset_id is not null
  and not exists (
    select 1 from public.media_asset m where m.workspace_id = g.workspace_id and m.id = g.media_asset_id
  );

alter table public.gen_output
  add constraint gen_output_media_asset_fkey foreign key (workspace_id, media_asset_id)
  references public.media_asset (workspace_id, id) on delete cascade
  deferrable initially deferred;

create index gen_output_media_asset_idx on public.gen_output (workspace_id, media_asset_id)
  where media_asset_id is not null;
