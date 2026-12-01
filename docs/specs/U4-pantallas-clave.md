# U4 — Pantallas clave: Hoy, Tareas y Contenido

- Módulo: Núcleo (UI)
- Agente / modelo: Claude Code / sonnet
- Depende de: U2 y U3 (tokens y navegación ya fusionados)
- Te necesita: solo fusionar. No hay migraciones.
- Diseño de referencia: lienzo «Solo & Crew UI» (Hoy, Tareas y Contenido, en escritorio y móvil).

## Cómo se ejecuta

Son tres bloques independientes: **U4a Hoy**, **U4b Tareas** y **U4c Contenido**. Por la regla de una tarjeta por sesión, ejecútalos como tres PR separados, en este orden (de menor a mayor riesgo): U4a, U4b, U4c. Cada bloque cierra con sus propias pruebas. Si trabajas solo uno, no toques los archivos de los otros.

Reglas que valen en los tres bloques (de `AGENTS.md`): UI en español, sin librerías de UI nuevas, estilos simples, componentes de servidor y Server Actions, validación en servidor con funciones puras probadas en `lib/`. Nada de variables de entorno ni secretos nuevos. **No cambies consultas, RLS, Server Actions ni reglas de negocio**: esta tarjeta solo cambia presentación y la lógica de vista descrita abajo.

## Objetivo

Que las tres pantallas más usadas se vean y se manejen como en el diseño: jerarquía clara, tarjetas planas con borde, acciones visibles y objetivos táctiles de 44px, con la paleta oliva de U2.

## U4a — Hoy (`app/espacio/page.tsx`)

- Cabecera: fecha del día en texto pequeño (zona del perfil, como hoy con `todayIn`/`formatDay`), título «Hoy» y botón primario «Nueva tarea» (enlace a la página de tareas con `nuevo=1`).
- Captura rápida: el campo de búsqueda/captura que ya existe pasa a ser una fila con campo y botón, ancho completo. No cambies a qué acción envía.
- Aviso de aprobaciones: una franja con el texto «N cosas esperan tu aprobación» y un enlace «Revisar» a `/aprobaciones`, solo cuando N > 0. Reutiliza el helper de conteo de U3 (`lib/approvals/count.ts` o el nombre que haya quedado); si U3 no lo entregó, omite la franja y anótalo en `.agent-logs/TAREAS-OSCAR.md`. Usa los tokens de aviso de U2.
- Secciones Vencidas, Hoy y Próximos 7 días: cada una en una tarjeta blanca con borde, título con la fuente de display (Vencidas en `--destructive`), contador a la derecha y filas de al menos 60px con botón de marcar hecha (44px), título, metadatos y fecha. Los textos vacíos actuales («Nada vencido.», etc.) se mantienen.
- Contenido programado: tarjeta con las piezas de los próximos 7 días (ya se consultan) y su estado como píldora. Enlace «Ver todo» a `/espacio/contenido`.
- En móvil las dos columnas pasan a una sola.

## U4b — Tareas (`app/espacio/tareas/page.tsx`, `tareas/ui.tsx`)

- La vista Tablero pasa a ser la vista principal del diseño: tres columnas (Pendiente, En curso, Hecho) en tarjetas blancas con borde sobre columnas de fondo `--muted`. La vista Lista se conserva. El selector Tablero/Lista pasa a un control segmentado; sigue usando el parámetro `vista` y `href()` existentes.
- **No cambies el valor por defecto de `vista` ni los parámetros de la URL.** Si quieres que Tablero sea la vista inicial, es una decisión de Óscar: déjalo como pregunta en el PR, sin hacerlo.
- Tarjeta de tarea: título, etiqueta (empresa u oportunidad si la hay), fecha de vencimiento (en `--destructive` si está vencida), responsable y una acción (Empezar, Marcar hecha, Reabrir según el estado). Reutiliza `DoneButton`, `StatusForm` y los componentes de `ui.tsx`; no dupliques la lógica.
- El aviso de tareas en curso usa `WipWarning` y `wipState` como hoy. Solo cambia su aspecto a los tokens de aviso de U2.
- Filtros por estado como chips (activo en fondo oscuro). Siguen siendo enlaces con `estado`.
- En móvil, las columnas pasan a pestañas por estado (Pendiente · N, En curso · N, Hecho · N) con una sola columna visible. Es solo CSS/estructura: la pestaña activa sale del parámetro `estado` ya existente.

## U4c — Contenido (`app/espacio/contenido/page.tsx`, `contenido/ui.tsx`)

- Tira de estados arriba: cinco tarjetas con el nombre (`CONTENT_STATUS_LABEL`) y el conteo, en este orden: Idea, Borrador, En revisión, Aprobada, Publicada. La activa va en fondo oscuro. Son enlaces con el parámetro `estado` actual; «sin filtro» muestra todos como hoy.
- Lista: filas de al menos 68px con icono por canal, título, canal y fecha programada (con la zona de la pieza) y la píldora de estado. La fila seleccionada (`editar=<id>`) se resalta con `--sidebar-accent`.
- Panel de detalle a la derecha (debajo en móvil): canal y fecha, título, cuerpo, etiquetas de zona y autoría, y las acciones que ya calcula `contentActions(status, { canWrite, canApprove })`. **No cambies quién puede aprobar ni cuándo:** «Aprobar» solo aparece con `canApprove`, y «Marcar publicada» y las demás se quedan como están.
- Junto al botón «Aprobar» va la nota: «Al aprobar no se publica sola: se programa para la fecha indicada.» Verifica antes que es verdad en el flujo actual (aprobar solo programa; publicar es un paso aparte con «Marcar publicada»). Si no coincide, cambia el texto para que diga lo que realmente pasa.
- En móvil: chips de estado con desplazamiento, lista y, al abrir una pieza, el detalle a pantalla completa con Aprobar y Pedir cambios abajo.
- Conserva intactos `BodyEditor`, `DraftDialog` y todo el flujo de generación con IA y de importación: solo cambian los contenedores y estilos que los rodean.

## Fuera de alcance

- Pantallas no listadas aquí (Aprobaciones, Calendario, Personas, Tableros, Editor, Pizarra, etc.): heredan U2 y U3 y se tratan en tarjetas aparte.
- Arrastrar y soltar en el tablero de tareas, nuevas consultas, nuevos estados o permisos.
- Datos de ejemplo del diseño (nombres, cifras, fechas): no se copian al código ni al seed. La pantalla muestra datos reales.
- Cambios de esquema, migraciones o RLS.

## Criterios de aceptación (criterio de terminado)

- U4a: Hoy muestra cabecera, captura, secciones en tarjetas, contenido programado y, con pendientes, la franja de aprobaciones. Nada cambia en qué tareas aparecen ni en su orden.
- U4b: Tareas muestra el tablero de tres columnas con tarjetas y el control Tablero/Lista; el filtro por estado y las acciones funcionan igual que antes; en móvil se navega por pestañas.
- U4c: Contenido muestra la tira de estados con conteos correctos, la lista y el panel de detalle; solo quien podía aprobar ve «Aprobar».
- Contraste AA en textos y estados; todo botón y enlace principal mide al menos 44px; foco visible por teclado; sin scroll horizontal en 390px.
- Con otro rol (employee, contractor, viewer) las pantallas muestran solo lo que ya mostraban, sin acciones nuevas.

## Pruebas obligatorias

- Unitarias (vitest) para cualquier función pura nueva en `lib/` (por ejemplo conteos por estado, agrupación de tareas por columna, texto de la franja de aprobaciones). Una función por responsabilidad, con casos de borde (cero, uno, muchos).
- Si extraes helpers a `tests/helpers/`, no cambies los casos de N4.
- Si no cambias consultas ni permisos, no hace falta prueba de base de datos nueva. Si tocas alguna, un archivo `tests/u4-*.test.ts` al estilo de `tests/rls-roles.test.ts` (JWT firmados, `describe.skipIf` sin `SUPABASE_TEST_*`).
- `npm run lint`, `npm run typecheck` y `npm test` en verde.
- Revisión visual en la vista previa de Vercel, escritorio y 390px, con un usuario por rol del seed (owner, employee, contractor, viewer). Enlaza la vista previa en el PR.

## Cómo probarlo

Abre la vista previa, entra con cada usuario del seed y recorre Hoy, Tareas (Tablero y Lista, con y sin filtro) y Contenido (cada estado, abriendo una pieza). Comprueba en un teléfono o en un ancho de 390px que no hay scroll horizontal y que las acciones se alcanzan con el pulgar.
