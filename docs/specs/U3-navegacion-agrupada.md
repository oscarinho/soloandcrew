# U3 — Navegación agrupada del espacio

- Módulo: Núcleo (UI)
- Agente / modelo: Claude Code / sonnet
- Depende de: U2 (usa los tokens nuevos; puede desarrollarse en paralelo, pero se fusiona después)
- Te necesita: solo fusionar. No hay migraciones.
- Diseño de referencia: lienzo «Solo & Crew UI» (componentes de navegación lateral y barra inferior móvil).

## Objetivo

Sustituir el menú plano con desplegable «Más» por una barra lateral con grupos visibles y títulos de sección, y dar al móvil una barra inferior de cinco pestañas. Aprobaciones sube al primer grupo con un conteo de pendientes.

## Alcance

### 1. Datos (`lib/nav.ts`)

- Reemplaza `group: "principal" | "mas" | "pie"` por grupos nombrados:

| Grupo | Título visible | Secciones (en este orden) |
|---|---|---|
| `principal` | (sin título) | Hoy, Aprobaciones |
| `trabajo` | Trabajo | Tareas, Calendario, Tableros, Personas |
| `crear` | Crear | Contenido, Editor, Pizarra, Generación, Biblioteca |
| `conocimiento` | Conocimiento | Documentos, Páginas |
| `marca` | Marca | Marca, Identidad |
| `pie` | (sin título) | Ajustes |

- Exporta `NAV_GROUPS` (lista ordenada con `id`, `title` opcional y sus secciones) además de `NAV_SECTIONS`. Mantén `NAV_SECTIONS` como lista plana (la usan otras pruebas y módulos).
- Mantén `fromModule` para los módulos de `lib/modules/*` y que tomen `href` y `label` de su `moduleLink`; solo cambia el grupo que reciben.
- No cambies `activeSectionHref` ni su comportamiento (prefijo de ruta más largo gana).
- Añade a `NavSection` un campo opcional `mobileTab?: boolean` para marcar las cuatro secciones fijas de la barra inferior: Hoy, Tareas, Calendario y Contenido (que aparece como «Crear»). La quinta pestaña, «Más», abre la lista completa.

### 2. Barra lateral (`app/espacio/nav.tsx`)

- Renderiza los grupos de `NAV_GROUPS`: título en mayúsculas pequeñas (`text-xs`, `tracking-wider`, color `--sidebar-muted`) y debajo los ítems.
- Elimina el `<details>` «Más». Todos los grupos van visibles; si la lista excede la altura, la barra lateral hace scroll interno.
- Ítem activo: fondo `--sidebar-accent`, texto `--sidebar-primary`, `font-semibold` y `aria-current="page"` (ya existe).
- Ítems no listos (`ready: false`) mantienen el texto «Pronto» sin enlace.
- Cada ítem mide al menos 44px de alto.
- Aprobaciones muestra una insignia con el número de pendientes (ver punto 4). Sin pendientes no se muestra insignia.

### 3. Móvil (`app/espacio/layout.tsx` y un componente nuevo `app/espacio/tabs.tsx`)

- Hasta el breakpoint `md`: barra inferior fija de cinco pestañas: Hoy, Tareas, Calendario, Crear (Contenido) y Más. La pestaña activa usa el mismo estilo que el ítem activo de la barra lateral.
- «Más» abre una hoja (reutiliza `components/ui/dialog.tsx`; no añadas librerías) con la navegación completa agrupada.
- Desde `md`: se muestra la barra lateral y no la inferior.
- Reserva espacio inferior en el contenido para que la barra fija no tape el final de la página (`pb` equivalente a su alto más el área segura del dispositivo).
- Objetivos táctiles de 44px mínimo.

### 4. Conteo de aprobaciones pendientes

- Un helper de servidor en `lib/` (por ejemplo `lib/approvals/count.ts`) que devuelve cuántas aprobaciones hay pendientes para el miembro actual.
- **Antes de implementarlo**, mira qué consulta usa hoy `app/aprobaciones/` para listar pendientes y reutilízala (no inventes tablas ni columnas). Si el conteo no se puede obtener con las políticas RLS actuales para el rol del usuario, no cambies RLS: deja la insignia fuera, anótalo en `.agent-logs/TAREAS-OSCAR.md` y entrega el resto de la tarjeta.
- El conteo es solo lectura, respeta RLS tal cual, y los agentes no lo ven afectado. No muestres más de «9+».
- El layout lo calcula en el servidor y lo pasa a `EspacioNav` como prop. Sin conteo disponible, no se muestra insignia.

## Fuera de alcance

- Cambiar páginas, contenido o rutas.
- Buscador global, atajos de teclado, favoritos o reordenar la navegación por usuario.
- Nuevas secciones. Si una sección futura no existe, entra con `ready: false` como hoy.
- Cambios de esquema, migraciones o políticas RLS.

## Criterios de aceptación (criterio de terminado)

- En escritorio se ven los cinco grupos con sus títulos y no existe el desplegable «Más».
- La sección activa se resalta en todas las rutas de `/espacio` y en `/aprobaciones`.
- En móvil aparece la barra inferior con cinco pestañas y «Más» abre la lista completa agrupada.
- Aprobaciones muestra el número de pendientes cuando hay; con cero no muestra nada.
- El contenido de la página no queda tapado por la barra inferior.
- La navegación se puede recorrer con teclado y el enlace activo tiene `aria-current="page"`.

## Pruebas obligatorias

- Unitarias (vitest): `lib/nav.ts` sin rutas repetidas; cada sección pertenece a exactamente un grupo; el orden de `NAV_GROUPS` es el de esta spec; `activeSectionHref` sigue marcando `/espacio/ajustes` sin marcar `/espacio`; las secciones con `mobileTab` son exactamente cuatro. Ajusta las pruebas existentes que usen `group: "mas"` o `"principal"` sin cambiar sus casos de fondo (por ejemplo `tests/u1-validacion.test.ts`, `tests/o7-integracion-unit.test.ts`, `tests/w1-pizarra-unit.test.ts`, `tests/b1b-brand-ui.test.ts` si dependen de la lista).
- Unitaria del helper de conteo si es una función pura (por ejemplo el recorte a «9+»).
- Si el conteo toca la base de datos, una prueba al estilo de `tests/rls-roles.test.ts`, en `tests/u3-navegacion.test.ts` (JWT firmados, `describe.skipIf` sin `SUPABASE_TEST_*`): el owner cuenta sus pendientes; un usuario de otro workspace no los ve; el viewer no ve más de lo que ya veía.
- `npm run lint`, `npm run typecheck` y `npm test` en verde.
- Revisión visual en la vista previa de Vercel en ancho de escritorio y de teléfono (390px).

## Cómo probarlo

Abre la vista previa, entra con un usuario del seed y recorre Hoy, Tareas, Contenido, Aprobaciones y Ajustes en escritorio y en un teléfono. Comprueba que «Más» muestra todas las secciones y que la pestaña activa cambia al navegar.
