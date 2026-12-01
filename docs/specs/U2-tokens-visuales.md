# U2 — Tokens visuales: oliva, neutros cálidos y tipografía

- Módulo: Núcleo (UI)
- Agente / modelo: Claude Code / sonnet
- Depende de: U1
- Te necesita: solo fusionar. No hay migraciones.
- Diseño de referencia: lienzo «Solo & Crew UI» (pantallas Hoy, Tareas, Contenido, Aprobaciones, Calendario, Personas; variante de acento oliva).

## Objetivo

Cambiar el sistema visual de toda la app sin tocar la estructura de las páginas: acento verde oliva, neutros cálidos con más contraste, tipografía nueva y tarjetas planas con borde. Todo sale de los tokens de `app/globals.css`; las páginas heredan el cambio.

## Alcance

### 1. Colores (`app/globals.css`, bloque `:root`)

| Token | Hoy | Nuevo |
|---|---|---|
| `--background` | `#fff` | `#FAF7F2` |
| `--card` | `#fff` | `#fff` |
| `--border` | `#e5e7eb` | `#D9D1C2` |
| `--muted` | `#f3f4f6` | `#EFE9DD` |
| `--muted-foreground` | `#525252` | `#4A453C` |
| `--primary` | `#92400e` | `#5A6B2B` |
| `--primary-foreground` | `#1A1400` | `#FFFFFF` |
| `--ring` | `#B45309` | `#5A6B2B` |
| `--sidebar` | `#FFFFFF` | `#FFFFFF` |
| `--sidebar-border` | `#e5e7eb` | `#D9D1C2` |
| `--sidebar-hover` | `#f3f4f6` | `#F2ECE0` |
| `--sidebar-muted` | `#525252` | `#4A453C` |
| `--sidebar-accent` | `rgba(146,64,14,.10)` | `rgba(90,107,43,.14)` |
| `--sidebar-primary` | `#92400e` | `#3F4C1C` |

- `--sidebar-primary` es el texto del ítem activo: por eso es más oscuro que `--primary`.
- `--destructive` (`#b42318`) y `--foreground` (`#171717`) no cambian.
- Zona de avisos (antes amarillo): fondo `#EEF1E0`, borde `#CDD6A6`, texto `#3F4C1C`. Añádelos como tokens (`--notice`, `--notice-border`, `--notice-foreground`) y mapéalos en `@theme inline`.

### 2. El botón primario deja de usar `accent`

Hoy los botones primarios y la marca usan el token `accent` (amarillo `#f0b429`), no `primary`. Hay que moverlos a `primary`:

- `components/ui/button.tsx`: variante `primary` → `border-primary bg-primary text-primary-foreground hover:bg-primary/90`.
- `app/globals.css` (regla con `border-accent bg-accent … text-accent-foreground`, cerca de la línea 184): mismo cambio a `primary`.
- `components/shell/brand.tsx`: la marca pasa de `bg-accent text-accent-foreground` a `bg-primary text-primary-foreground`.
- `components/ui/badge.tsx`: la variante `soon` deja el amarillo (`bg-[#fef3c7] text-[#92400e]`) y usa los tokens de aviso. `primary` pasa a `bg-primary/10 text-primary` (ya lo es; verificar contraste con el nuevo valor).
- Tras el cambio, `--accent` y `--accent-foreground` quedan sin uso visible. Déjalos definidos con los valores actuales por compatibilidad y anótalo en el PR; no los borres.
- Busca con `grep` cualquier otro `#92400e`, `#B45309`, `#f0b429` o `amber` fuera de `lib/supabase/` y cámbialo a tokens. No reescribas componentes ajenos a este cambio.

### 3. Tipografía (`app/layout.tsx`, `app/globals.css`)

- Con `next/font/google`: `Bricolage_Grotesque` (pesos 600 y 700) para títulos y `Inter` (400, 500, 600) para el cuerpo; sustituyen a Nunito. Variables CSS `--font-display` y `--font-body`.
- `--font-sans` apunta a Inter; añade `--font-display`. Los `h1`, `h2` y `h3` de `.page-content` usan la fuente de display.
- `h1`: `text-4xl` en móvil y `text-[2.75rem]` desde `sm`, con `tracking-tight` (como hoy). Sin cambio de tamaños en el resto.

### 4. Forma

- Radios: `--radius-control` 12px, `--radius-card` 16px, `--radius-panel` 20px.
- `--shadow-card`: quitar sombra (tarjetas planas con borde `--border`). Si algún componente depende visualmente de la sombra, ponle borde en vez de sombra.
- Eliminar el fondo de puntos de `#contenido-principal.page-content` (`radial-gradient … background-size: 22px 22px`). El fondo del contenido es `--background`.
- Objetivos táctiles de 44px mínimo en botones y filas de lista (hoy `min-h-9`/`min-h-10` en algunos); súbelos a `min-h-11` solo donde el diseño lo pide (botón primario, enlaces de navegación, controles de formularios principales).

## Fuera de alcance

- Cambiar estructura de páginas, navegación (es U3) o pantallas concretas (U4).
- Modo oscuro.
- Refactorizar `.canvas-boundary` o los estilos de Mantine, el kanban y el editor: deben seguir iguales.
- Tocar `lib/`, `supabase/` o dependencias nuevas (solo `next/font`, que ya viene con Next).

## Riesgos

- `.canvas-boundary` usa `all: revert-layer` para proteger Mantine, el kanban y el editor. Comprueba a mano que `/espacio/tableros`, `/espacio/editor` y `/espacio/pizarra` no cambien de aspecto salvo el color de fondo heredado.
- El texto blanco sobre `#5A6B2B` debe cumplir 4.5:1. Verifícalo con un chequeador (no a ojo) y deja el resultado en el PR.
- Cualquier color fijo en hexadecimal en componentes (como el `soon` del badge) no cambia solo con los tokens: por eso el paso 2 pide buscarlos.

## Criterios de aceptación (criterio de terminado)

- Todas las páginas de `/espacio` y `/aprobaciones` muestran botones primarios en oliva con texto blanco, fondo crema `#FAF7F2` y tarjetas blancas con borde `#D9D1C2`.
- No quedan amarillo `#f0b429` ni ámbar `#92400e`/`#B45309` visibles en la interfaz.
- Los títulos usan Bricolage Grotesque y el cuerpo Inter; Nunito ya no se carga.
- El fondo de puntos desapareció.
- Foco visible en teclado con el nuevo `--ring`.
- Tableros, editor y pizarra no tienen regresiones visuales.

## Pruebas obligatorias

- `npm run lint`, `npm run typecheck` y `npm test` en verde.
- Prueba unitaria (vitest) que lea `app/globals.css` y verifique que `--primary` es `#5A6B2B` y que ningún archivo bajo `app/` o `components/` contiene `#92400e`, `#B45309` ni `#f0b429` (lista blanca: `lib/supabase/`). Si el repo ya tiene una prueba de estilos (por ejemplo `tests/b1b-brand-ui.test.ts`), ajústala en vez de duplicarla y no cambies casos ajenos a esta tarjeta.
- Revisión visual en la vista previa de Vercel de: Hoy, Tareas, Contenido, Aprobaciones, Calendario, Personas, Ajustes y Tableros. Enlaza la vista previa en el PR.

## Cómo probarlo

Abre la vista previa de Vercel, entra con un usuario del seed y recorre las páginas listadas. Comprueba también `/login` y la portada `/`.
