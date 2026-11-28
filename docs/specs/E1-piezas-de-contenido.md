# E1 — Piezas de contenido con estados y aprobación

- Módulo: Contenido
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: K1
- Te necesita: solo fusionar y `npx supabase db push --remote`

## Objetivo

Escribir y aprobar piezas de contenido, planificarlas en el calendario y marcarlas como publicadas a mano con su enlace. No se conecta a LinkedIn ni a otra red.

## Alcance

- Migración nueva `content_piece`:
  - Columnas: `id`, `workspace_id`, `title`, `body`, `channel` (`linkedin`, `instagram`, `facebook`, `youtube`, `tiktok`, `newsletter`, `otro`), `status` enum `content_status` (`idea`, `borrador`, `revision`, `aprobado`, `publicado`), `planned_for timestamptz` y `timezone text`, `company_id` y `opportunity_id` opcionales (alcance como C1), `published_url` (obligatorio en `publicado`), `approved_by`, `approved_at`, `created_by` y fechas.
  - Pasar a `aprobado` solo por `public.approve_content_piece(p_piece uuid)` (`security definer`): la aprueba el owner, o un employee con `approval_delegation` vigente de tipo `content`. Un trigger impide poner `aprobado` con UPDATE directo.
  - Editar el cuerpo de una pieza aprobada la devuelve a `revision`.
  - RLS:
    - Owner y employee: todo el espacio.
    - Contractor: crea y edita en su alcance, pero no aprueba.
    - Viewer: lee su alcance.
    - Agentes: solo leen.
  - GRANT explícitos y auditoría.
- `/espacio/contenido`: lista por estado con selector, editor con contador de caracteres (LinkedIn 3000), fecha y hora planificadas en la zona del perfil, «Enviar a revisión», «Aprobar» (si corresponde) y «Marcar publicada» con URL.
- Las piezas con `planned_for` aparecen en el Calendario (K1) y en Hoy.
- `lib/nav.ts`: Contenido pasa a `ready: true`.
- Seed: una pieza en idea, una en revisión y una aprobada.

## Fuera de alcance

Publicar por API (LinkedIn u otras), editor de imágenes o video, generación con IA, métricas.

## Criterios de aceptación (criterio de terminado)

El owner crea una pieza, la planifica, la aprueba, la ve en el calendario y la marca publicada con su URL. El employee con delegación `content` aprueba. El contractor no aprueba.

## Pruebas obligatorias

`tests/e1-content.test.ts`:

1. UPDATE directo a `aprobado` falla.
2. Aprueban el owner y el employee delegado; el contractor no.
3. `publicado` sin URL falla.
4. Editar una pieza aprobada la pasa a revisión.
5. Alcance del contractor y del viewer.

Unitarias del contador y de la conversión de zona horaria.
