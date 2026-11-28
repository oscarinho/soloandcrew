# B1a — Brand kit: esquema, Storage y RLS

- Módulo: Brand kit
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: M1b
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Guardar el kit de marca del espacio (colores, tipografías, logos y voz) con versiones. Solo se usa la versión aprobada.

## Alcance

Migración nueva:

- `brand_kit_version`:
  - Columnas: `id`, `workspace_id`, `version int` (único por workspace), `status` (`borrador` o `aprobada`), `colors jsonb` (lista de `{name, hex}`; hex `#RRGGBB` validado por una función `immutable` en un check), `fonts jsonb` (`{heading, body}`), `voice text`, `voice_examples text[]`, `avoid text[]`, `logo_paths text[]` (rutas de Storage), `created_by`, `approved_by`, `approved_at` y fechas.
  - Un solo borrador por workspace (índice único parcial). Una versión aprobada no se modifica (trigger).
- RLS:
  - Owner y employee leen todo y crean o editan el borrador.
  - Contractor y viewer leen solo versiones aprobadas.
  - Agentes: solo lectura con scope `read`.
  - Sin DELETE de versiones aprobadas.
- `public.approve_brand_kit(p_version uuid)` (`security definer`, `search_path = ''`): puede aprobar el owner, o un employee con `approval_delegation` vigente de tipo `brand`. Escribe `audit_event`.
- Storage:
  - Bucket privado `brand-assets` creado en la migración (`insert into storage.buckets ... on conflict do nothing`, 5 MB, png, jpeg, webp y svg+xml).
  - Rutas `<workspace_id>/logos/<uuid>.<ext>`.
  - Políticas sobre `storage.objects` para ese bucket: leer, si es miembro activo del workspace de la primera carpeta y `agent_allows` read; subir, actualizar y borrar, owner o employee y nunca agente.
  - El uuid de la carpeta se convierte con un helper seguro (`private.try_uuid(text)`, null si no es uuid).
- `public.mcp_get_context` (de M1a): `create or replace` en esta migración nueva para añadir la voz aprobada (`voice`, `voice_examples`, `avoid`) si existe. Misma firma.
- `.github/workflows/ci.yml`: quita `storage-api` de la lista `-x` de `supabase start` (solo ese cambio), para que las pruebas usen Storage.
- Seed: una versión aprobada para el workspace de prueba.

## Fuera de alcance

UI (B1b), generación de imágenes, fuentes subidas por el usuario, plantillas.

## Criterios de aceptación (criterio de terminado)

El owner sube un logo a su carpeta y no a la de otro workspace. El viewer no sube. La versión aprobada es inmutable y solo esa la ven contractor y viewer.

## Pruebas obligatorias

`tests/b1a-brand.test.ts`:

1. Hex inválido falla.
2. Segundo borrador falla.
3. Editar una versión aprobada falla.
4. Aprueban el owner y un employee con delegación `brand` (la crea la prueba); un employee sin delegación no puede.
5. Contractor no ve borradores.
6. Subida a Storage: el owner a su carpeta sí y a una carpeta con otro uuid no; el viewer no sube; un employee descarga.
7. `mcp_get_context` incluye la voz aprobada.
