# U1 — Portada, navegación del espacio y perfil editable

- Módulo: Núcleo
- Agente / modelo: Claude Code / sonnet (corrida larga)
- Depende de: N2
- Te necesita: solo fusionar y, tras fusionar, `npx supabase db push --remote`

## Objetivo

Quien llega a la portada ve qué es Solo & Crew y un botón Entrar. Dentro del espacio hay una navegación estable para los módulos que vienen y una página de Ajustes donde cada persona edita su nombre y zona horaria, y el dueño el nombre del espacio.

## Alcance

- `app/page.tsx`: portada con nombre, una frase de propuesta y botón «Entrar» (a `/login`). Con sesión activa, el botón dice «Ir a mi espacio» (a `/espacio`).
- `lib/nav.ts`: lista única de secciones `{ href, label, ready }`: Hoy `/espacio`, Personas `/espacio/personas`, Tareas `/espacio/tareas`, Calendario `/espacio/calendario`, Contenido `/espacio/contenido`, Marca `/espacio/marca`, Páginas `/espacio/paginas`, Aprobaciones `/aprobaciones`, Ajustes `/espacio/ajustes`. Las que aún no existen van con `ready: false` y se muestran como texto con «Pronto», sin enlace. Cada tarjeta posterior cambia su sección a `ready: true`.
- `app/espacio/layout.tsx`: muestra la navegación y, en la cabecera, el nombre visible del perfil en vez del correo.
- Migración nueva `profile`: `user_id uuid primary key references auth.users on delete cascade`, `display_name text not null` (1 a 80 caracteres tras `trim`), `timezone text not null default 'America/Guayaquil'`, `created_at`, `updated_at` (trigger `public.set_updated_at`).
  - RLS: SELECT de la fila propia y de personas con las que comparte un workspace con membresía activa (helper en `private`, `security definer`, `search_path = ''`). INSERT y UPDATE solo de la fila propia y nunca desde un agente. Sin DELETE.
  - GRANT explícitos como en `20261128150000_grants_data_api.sql`.
- `/espacio/ajustes`: formulario con nombre visible y zona horaria (lista de `Intl.supportedValuesOf('timeZone')`); para el owner, además, el nombre del workspace (la política `workspace_update` ya existe). Server Actions con validación en servidor. Si no hay perfil, se crea con el `full_name` de Google o la parte local del correo.
- `supabase/seed.sql`: un perfil para cada usuario del seed.

## Fuera de alcance

Avatar o fotos, invitar miembros, cambiar correo, borrar cuenta, temas de color.

## Criterios de aceptación (criterio de terminado)

- Sin sesión, `/` muestra Entrar; con sesión, Ir a mi espacio.
- La navegación aparece en todas las páginas de `/espacio` y marca la sección activa.
- Una persona cambia su nombre y zona horaria y lo ve en la cabecera; no puede cambiar el perfil de otra.
- Solo el owner ve y guarda el nombre del espacio.

## Pruebas obligatorias

- Unitarias (vitest): validación del nombre (vacío, espacios, >80) y de la zona horaria; `lib/nav.ts` sin rutas repetidas.
- Base de datos, estilo `tests/rls-roles.test.ts`, en `tests/u1-profile.test.ts`: cada usuario lee y edita su perfil; no edita el de otro; un empleado lee el perfil del owner del mismo espacio; un usuario de otro workspace (créalo dentro de la prueba con la service role) no lo lee; un agente no escribe perfiles; el viewer no renombra el workspace y el owner sí.
