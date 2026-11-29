# T1 — Pruebas E2E con Playwright

- Módulo: Calidad
- Agente / modelo: Claude Code / sonnet (corrida larga o sesión manual)
- Depende de: `origin/main` actual (W1 #31 y E2 #32 ya fusionados, tip `2978edc`). Recomendado lanzarla **después de fusionar O7** para no chocar en `package.json`/`package-lock.json`. No depende funcionalmente de O7. En la cola va después de S1, que añade el paso `Privilegios (pgTAP)` al job `db`: no lo quites ni lo cambies.
- Rama: `card/T1-pruebas-e2e` · PR: `[T1] Pruebas E2E`
- Migración: ninguna. No crees ni edites archivos en `supabase/migrations/`. No toques `lib/supabase/types.ts` ni `supabase/seed.sql`.
- Te necesita: solo fusionar. Sin `db push`. Para correrlas en tu Mac: Docker Desktop abierto y `npm run e2e`.

## Objetivo

Que una herramienta pruebe la app sola, por la interfaz, sin que Óscar haga clic: Playwright abre Chromium, entra como los usuarios del seed (sin Google), recorre los flujos clave y deja reporte HTML y capturas. La suite ya se escribió y se ejecutó contra `main` en `2978edc` con Supabase local: 17 de 17 en verde (2 de ellas son `test.fail` que documentan fallos conocidos). Esta tarjeta la mete en el repo tal cual, con un script `npm run e2e` y un job de CI opcional.

## Alcance

- Dependencia nueva: `@playwright/test` versión exacta `1.65.1` (Apache-2.0) como devDependency: `npm install --save-exact -D @playwright/test@1.65.1`. Deja `package-lock.json` commiteado. No añadas otra librería.
- `package.json`, en `scripts`: `"e2e": "bash scripts/e2e-local.sh"` y `"e2e:ui": "playwright test --ui"`. No cambies los demás scripts.
- Archivos nuevos, con el contenido EXACTO del anexo: `playwright.config.ts`, `e2e/auth.ts`, `e2e/helpers.ts`, `e2e/*.spec.ts` (7 archivos), `e2e/LEEME.md`, `scripts/e2e-local.sh` (ejecutable, `chmod +x`).
- `.gitignore`: añadir `/e2e-report/`, `/test-results/` y `/playwright-report/`.
- `.github/workflows/ci.yml`: añadir al final el job `e2e` del anexo, idéntico. No toques los jobs `check` ni `db`. El job lleva `continue-on-error: true`: no bloquea fusiones.
- Si una prueba falla en tu entorno, corrige la PRUEBA solo si el selector o el texto cambió en main; si es un fallo real de la app, NO lo arregles en esta tarjeta: márcalo con `test.fail(true, "Bug: …")` y anótalo en el cuerpo del PR.

## Reglas

- `vitest.config.ts` ya limita `include` a `tests/**/*.test.ts`: los `e2e/*.spec.ts` no deben entrar en `npm test`. Comprueba que `npm test` no los recoge.
- `e2e/auth.ts` se niega a correr si `NEXT_PUBLIC_SUPABASE_URL` no es `127.0.0.1`/`localhost`. No quites esa protección: las pruebas cambian contraseñas de los usuarios del seed.
- Sin secretos ni variables nuevas en Vercel o GitHub. Las llaves que usa el job son las fijas de demo del stack local.
- El servidor de pruebas usa el puerto 3100 (no el 3000) y `reuseExistingServer: false`, para no reutilizar un `npm run dev` que apunte a la nube.

## Fuera de alcance

Arreglar los bugs que la suite documenta (abajo), pruebas visuales por píxel, pruebas de Excalidraw/Konva dibujando, generación con IA, MCP, Biblioteca, Identidad, móvil o multi-navegador.

## Bugs conocidos que la suite documenta (no arreglar aquí)

1. `app/espacio/layout.tsx` redirige sin sesión con `next=/espacio` fijo: al entrar a `/espacio/tareas` sin sesión se pierde la sección pedida (`e2e/publico.spec.ts`, `test.fail`).
2. `/aprobaciones` muestra «Aprobar/Rechazar» al lector (viewer); el servidor sí lo rechaza con «No tienes permiso para decidir esta propuesta.» (`e2e/permisos.spec.ts`, `test.fail`).

## Otros hallazgos de la corrida (no arreglar aquí; para otra tarjeta)

- Cada petición con sesión deja en el log del servidor `Error: Route "/espacio…": Next.js encountered the unstable value Date.now() while prerendering` (viene de `supabase.auth` dentro de rutas con `cacheComponents`). Salió en 18 rutas durante la corrida; no rompió ninguna prueba.
- UX: en Hoy, el botón «Hecha» se parte en dos líneas («Hech/a») en las tarjetas estrechas; la barra lateral no llega al fondo en páginas largas; Aprobaciones muestra ids crudos («project 00000000»).
- Documentos y Tableros abren por URL pero no están en la barra lateral (lo cubre O7).

## Criterios de aceptación (criterio de terminado)

`npm run e2e` en una máquina con Docker levanta Supabase local, resetea con el seed, compila, corre la suite y termina en verde con reporte en `e2e-report/html/index.html`. Lint, typecheck, test y build en verde; jobs `check` y `db` de CI en verde; el job `e2e` corre y sube el artefacto `e2e-report` (si queda rojo, explica por qué en el PR; no bloquea).

## Pruebas obligatorias

La propia suite: `npx playwright test --list` muestra 17 pruebas. `bash -n scripts/e2e-local.sh` pasa y, si `shellcheck` está instalado, sin avisos. Si tienes Docker, corre `npm run e2e` y pega el resumen (`N passed`) en el PR; si no tienes Docker, dilo en el PR y deja que el job `e2e` de CI lo demuestre.

## Anexo A — job `e2e` para `.github/workflows/ci.yml` (añadir al final, dentro de `jobs:`)

```yaml

  # E2E con Playwright: la app real contra Supabase local en el runner. Opcional (no bloquea).
  e2e:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    continue-on-error: true
    steps:
      - uses: actions/checkout@v7

      - uses: actions/setup-node@v7
        with:
          node-version: 22
          cache: npm

      - uses: supabase/setup-cli@v3
        with:
          version: 3.4.0

      # Al arrancar por primera vez aplica todas las migraciones y el seed.
      - name: Start Supabase
        run: supabase start -x realtime,imgproxy,edge-runtime,logflare,vector,studio,mailpit,supavisor

      # Llaves fijas de demo del stack local (solo existe en este runner). No son secretos.
      - name: Export local Supabase env
        run: |
          supabase status -o env > /tmp/supabase.env
          {
            echo "NEXT_PUBLIC_SUPABASE_URL=$(grep '^API_URL=' /tmp/supabase.env | cut -d= -f2- | tr -d '"')"
            echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$(grep '^ANON_KEY=' /tmp/supabase.env | cut -d= -f2- | tr -d '"')"
            echo "SUPABASE_TEST_SERVICE_ROLE_KEY=$(grep '^SERVICE_ROLE_KEY=' /tmp/supabase.env | cut -d= -f2- | tr -d '"')"
          } >> "$GITHUB_ENV"

      - run: npm ci

      - name: Install Chromium
        run: npx playwright install --with-deps chromium

      # playwright.config.ts compila y levanta la app en el puerto 3100.
      - name: E2E
        run: npx playwright test
        env:
          E2E_OUT: e2e-report

      - name: Upload E2E report
        if: always()
        uses: actions/upload-artifact@v7
        with:
          name: e2e-report
          path: e2e-report
          retention-days: 7
          if-no-files-found: ignore
```

## Anexo B — archivos (copiar exactos)

### `playwright.config.ts`

```ts
import { defineConfig, devices } from "@playwright/test";

// E2E contra la app real + Supabase local (supabase start). Ver e2e/LEEME.md.
// Si E2E_BASE_URL no está, Playwright compila y levanta la app en el puerto 3100
// (no el 3000, para no reutilizar por error un `npm run dev` que apunte a la nube).
const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const outDir = process.env.E2E_OUT ?? "e2e-report";

export default defineConfig({
  testDir: "e2e",
  // Las pruebas escriben en la misma base: en serie, un solo worker.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: `${outDir}/artefactos`,
  reporter: [["list"], ["html", { outputFolder: `${outDir}/html`, open: "never" }]],
  use: {
    baseURL,
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    screenshot: "on",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run build && npx next start -p 3100", url: `${baseURL}/login`, timeout: 300_000, reuseExistingServer: false },
});
```

### `e2e/auth.ts`

```ts
// Sesión de prueba sin Google: pone contraseña a un usuario del seed (stack local)
// y obtiene las cookies de @supabase/ssr con el mismo formato que usa la app.
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import type { BrowserContext } from "@playwright/test";

export const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";

export const USERS = {
  owner: { id: "00000000-0000-0000-0000-0000000000a1", email: "owner@example.test" },
  employee: { id: "00000000-0000-0000-0000-0000000000a2", email: "employee@example.test" },
  contractor: { id: "00000000-0000-0000-0000-0000000000a3", email: "contractor@example.test" },
  viewer: { id: "00000000-0000-0000-0000-0000000000a4", email: "viewer@example.test" },
} as const;
export type Role = keyof typeof USERS;

// Contraseña solo para el stack local efímero; no es un secreto.
const PASSWORD = "e2e-local-only-Passw0rd!";

// Seguridad: estas pruebas cambian contraseñas y escriben datos. Solo contra el stack local.
function assertLocal() {
  const host = new URL(SB_URL).hostname;
  if (!["127.0.0.1", "localhost"].includes(host)) {
    throw new Error(`E2E solo corre contra Supabase local; NEXT_PUBLIC_SUPABASE_URL apunta a ${host}.`);
  }
}

export function admin() {
  assertLocal();
  if (!SERVICE) throw new Error("Falta SUPABASE_TEST_SERVICE_ROLE_KEY (supabase status -o env).");
  return createClient(SB_URL, SERVICE, { auth: { persistSession: false } });
}

export async function sessionCookies(role: Role) {
  const u = USERS[role];
  const { error: e1 } = await admin().auth.admin.updateUserById(u.id, { password: PASSWORD });
  if (e1) throw e1;
  const jar = new Map<string, string>();
  const sb = createServerClient(SB_URL, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { error } = await sb.auth.signInWithPassword({ email: u.email, password: PASSWORD });
  if (error) throw error;
  const host = new URL(BASE_URL).hostname;
  return [...jar].map(([name, value]) => ({ name, value, domain: host, path: "/", httpOnly: false, secure: false, sameSite: "Lax" as const }));
}

export async function loginAs(context: BrowserContext, role: Role) {
  await context.addCookies(await sessionCookies(role));
}
```

### `e2e/helpers.ts`

```ts
import { expect, type Page, type TestInfo } from "@playwright/test";

// Falla la prueba si la página lanza un error de JS no capturado.
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return () => expect(errors, `errores de JS en la página: ${errors.join(" | ")}`).toEqual([]);
}

export async function shot(page: Page, info: TestInfo, name: string) {
  const dir = process.env.E2E_OUT ?? "e2e-report";
  await page.screenshot({ path: `${dir}/capturas/${name}.png`, fullPage: true });
}

export const uniq = (p: string) => `${p} ${Date.now().toString(36)}`;

export function isoDaysFromNow(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

// Espera a que terminen los Suspense (sin «Cargando…») antes de afirmar ausencias.
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Cargando…")).toHaveCount(0, { timeout: 15_000 });
}
```

### `e2e/publico.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { shot, trackErrors } from "./helpers";

test("portada muestra Entrar", async ({ page }, info) => {
  const check = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Solo & Crew" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();
  await shot(page, info, "01-portada");
  check();
});

test("login muestra el botón de Google", async ({ page }, info) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /Entrar a Solo/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar con Google" })).toBeVisible();
  await shot(page, info, "02-login");
});

test("sin sesión, /espacio manda a /login", async ({ page }) => {
  await page.goto("/espacio");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)espacio$/);
});

// Bug conocido: el layout de /espacio redirige siempre con next=/espacio y se pierde
// la sección pedida. Cuando se arregle, esta prueba pasará y hay que quitar test.fail.
test("sin sesión, conserva la sección pedida en next", async ({ page }) => {
  test.fail(true, "Bug: app/espacio/layout.tsx usa next=/espacio fijo");
  await page.goto("/espacio/tareas");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)espacio(%2F|\/)tareas/, { timeout: 5_000 });
});
```

### `e2e/navegacion.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { settled, shot, trackErrors } from "./helpers";

// Todas las secciones de la barra lateral cargan sin error para el dueño.
const SECTIONS = ["Hoy", "Personas", "Tareas", "Calendario", "Contenido", "Marca", "Páginas", "Editor", "Pizarra", "Aprobaciones", "Ajustes"];

test("el dueño recorre todas las secciones", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  const check = trackErrors(page);
  await page.goto("/espacio");
  await expect(page.getByText("Dueño de prueba").first()).toBeVisible();
  for (const [i, name] of SECTIONS.entries()) {
    await page.getByRole("navigation").getByRole("link", { name, exact: true }).first().click();
    await settled(page);
    await expect(page.locator("main h1").first(), `sección ${name}`).toBeVisible();
    await expect(page.getByText(/No se pudieron cargar|Application error|Something went wrong/i)).toHaveCount(0);
    await shot(page, info, `10-nav-${String(i).padStart(2, "0")}-${name}`);
  }
  check();
});
```

### `e2e/tareas.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { isoDaysFromNow, shot, trackErrors, uniq } from "./helpers";

test("crear tarea, verla en Hoy y marcarla hecha", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  const check = trackErrors(page);
  const title = uniq("Tarea E2E");

  await page.goto("/espacio/tareas?nuevo=1");
  await page.locator('input[name="title"]').fill(title);
  await page.locator('input[name="due_on"]').fill(isoDaysFromNow(3));
  await page.locator('textarea[name="notes"]').fill("Creada por Playwright");
  await page.getByRole("button", { name: "Crear" }).click();
  await expect(page.getByRole("status")).toHaveText("Tarea guardada.");
  await expect(page.getByText(title)).toBeVisible();
  await shot(page, info, "20-tarea-creada");

  await page.goto("/espacio");
  const item = page.locator("li", { hasText: title });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: "Hecha" }).click();
  await expect(page.getByRole("status")).toHaveText("Tarea marcada como hecha.");
  await expect(page.locator("li", { hasText: title })).toHaveCount(0);
  await shot(page, info, "21-hoy-tarea-hecha");
  check();
});

test("una tarea sin título no se crea", async ({ page, context }) => {
  await loginAs(context, "owner");
  await page.goto("/espacio/tareas?nuevo=1");
  await page.getByRole("button", { name: "Crear" }).click();
  // El campo es required: el navegador bloquea el envío y seguimos en el formulario.
  await expect(page).toHaveURL(/nuevo=1/);
  await expect(page.getByRole("status")).toHaveCount(0);
});
```

### `e2e/conversacion.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { isoDaysFromNow, shot, trackErrors, uniq } from "./helpers";

test("registrar conversación desde Hoy con siguiente paso", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  const check = trackErrors(page);
  const next = uniq("Siguiente paso E2E");

  await page.goto("/espacio");
  await page.getByLabel("Buscar contacto").fill("Carla");
  await page.getByRole("button", { name: "Buscar" }).click();
  await page.getByRole("link", { name: "Carla Sin Empresa" }).click();
  await expect(page).toHaveURL(/registrar=1/);

  await page.locator('textarea[name="summary"]').fill("Llamada de prueba: le interesa la propuesta.");
  await page.locator('input[name="next_title"]').fill(next);
  await page.locator('input[name="next_due"]').fill(isoDaysFromNow(2));
  await shot(page, info, "30-conversacion-formulario");
  await page.getByRole("button", { name: "Registrar" }).click();

  await expect(page).toHaveURL(/\/espacio\?ok=conversacion/);
  await expect(page.getByRole("status")).toHaveText("Conversación registrada.");
  await expect(page.getByText(next)).toBeVisible();
  await shot(page, info, "31-conversacion-registrada");
  check();
});
```

### `e2e/aprobaciones.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { shot, trackErrors } from "./helpers";

test("el dueño aprueba y rechaza propuestas", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  const check = trackErrors(page);
  await page.goto("/aprobaciones");
  const cards = page.locator("form", { has: page.getByRole("button", { name: "Aprobar" }) });
  await expect(cards.first()).toBeVisible();
  const before = await cards.count();
  test.skip(before < 2, "Hacen falta 2 propuestas pendientes (supabase db reset repone el seed).");
  await shot(page, info, "40-aprobaciones-antes");

  await cards.first().getByRole("button", { name: "Aprobar" }).click();
  await expect(cards).toHaveCount(before - 1);
  await cards.first().getByRole("button", { name: "Rechazar" }).click();
  await expect(cards).toHaveCount(before - 2);
  await page.reload();
  await expect(page.getByText(/change_proposal\.(approve|decide|approved)/).first()).toBeVisible();
  await shot(page, info, "41-aprobaciones-despues");
  check();
});
```

### `e2e/espacios.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { shot, trackErrors, uniq } from "./helpers";

test.beforeEach(async ({ context }) => loginAs(context, "owner"));

test("documento nuevo se abre y guarda", async ({ page }, info) => {
  const check = trackErrors(page);
  await page.goto("/espacio/documentos");
  await page.getByRole("button", { name: "Nuevo documento" }).click();
  await expect(page).toHaveURL(/\/espacio\/documentos\/[0-9a-f-]{36}/);
  await expect(page.getByText("Guardado")).toBeVisible();
  await shot(page, info, "50-documento");
  check();
});

test("tablero nuevo con una tarjeta", async ({ page }, info) => {
  const check = trackErrors(page);
  const name = uniq("Tablero E2E");
  const card = uniq("Tarjeta E2E");
  await page.goto("/espacio/tableros");
  await page.locator('input[name="name"]').fill(name);
  await page.getByRole("button", { name: "Nuevo tablero" }).click();
  await expect(page).toHaveURL(/\/espacio\/tableros\/[0-9a-f-]{36}/);
  await expect(page.getByText(name).first()).toBeVisible();
  const firstColumnForm = page.locator("form", { has: page.getByRole("button", { name: "Añadir tarjeta" }) }).first();
  await firstColumnForm.locator('input[name="title"]').fill(card);
  await firstColumnForm.getByRole("button", { name: "Añadir tarjeta" }).click();
  await expect(page.getByText(card)).toBeVisible();
  await shot(page, info, "51-tablero");
  check();
});

test("pizarra nueva abre el lienzo", async ({ page }, info) => {
  const check = trackErrors(page);
  await page.goto("/espacio/pizarra");
  await page.getByRole("button", { name: "Nueva pizarra" }).first().click();
  await page.getByRole("dialog").locator('input[name="title"]').fill(uniq("Pizarra E2E"));
  await page.getByRole("dialog").getByRole("button", { name: "Crear" }).click();
  await expect(page).toHaveURL(/\/espacio\/pizarra\/[0-9a-f-]{36}/);
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await shot(page, info, "52-pizarra");
  check();
});

test("diseño nuevo abre el editor", async ({ page }, info) => {
  const check = trackErrors(page);
  await page.goto("/espacio/editor");
  await page.getByRole("button", { name: "Nuevo diseño" }).first().click();
  await page.getByRole("dialog").locator('input[name="title"]').fill(uniq("Diseño E2E"));
  await page.getByRole("dialog").getByRole("button", { name: "Crear" }).click();
  await expect(page).toHaveURL(/\/espacio\/editor\/[0-9a-f-]{36}/);
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await shot(page, info, "53-editor");
  check();
});
```

### `e2e/permisos.spec.ts`

```ts
import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { settled, shot } from "./helpers";

test("el lector no puede crear tareas", async ({ page, context }, info) => {
  await loginAs(context, "viewer");
  await page.goto("/espacio/tareas?nuevo=1");
  await settled(page);
  await expect(page.getByRole("heading", { name: "Tareas" })).toBeVisible();
  await expect(page.locator('input[name="title"]')).toHaveCount(0);
  await shot(page, info, "60-lector-tareas");
});

test("el lector no puede aprobar (el servidor lo rechaza)", async ({ page, context }, info) => {
  await loginAs(context, "viewer");
  await page.goto("/aprobaciones");
  await settled(page);
  await expect(page.getByRole("heading", { name: "Aprobaciones" })).toBeVisible();
  const approve = page.getByRole("button", { name: "Aprobar" });
  const before = await approve.count();
  test.skip(before === 0, "No hay propuestas visibles para el lector.");
  await approve.first().click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(approve).toHaveCount(before);
  await shot(page, info, "61-lector-aprobar-rechazado");
});

// UX conocido: /aprobaciones muestra Aprobar/Rechazar a quien no puede decidir.
// Cuando se oculten, esta prueba pasará y hay que quitar test.fail.
test("el lector no ve botones de aprobar", async ({ page, context }) => {
  test.fail(true, "UX: botones visibles para el lector");
  await loginAs(context, "viewer");
  await page.goto("/aprobaciones");
  await settled(page);
  await expect(page.getByRole("button", { name: "Aprobar" })).toHaveCount(0, { timeout: 3_000 });
});

test("el freelancer solo ve propuestas de su proyecto", async ({ page, context }, info) => {
  await loginAs(context, "contractor");
  await page.goto("/aprobaciones");
  await settled(page);
  await expect(page.getByRole("heading", { name: "Aprobaciones" })).toBeVisible();
  await expect(page.getByText("Calendario de entregas")).toHaveCount(0);
  await shot(page, info, "62-freelancer-aprobaciones");
});
```

### `scripts/e2e-local.sh`

```bash
#!/usr/bin/env bash
# Pruebas E2E (Playwright) contra Supabase LOCAL. Nunca toca la base de la nube.
# Requisitos: Docker en marcha. Uso, desde la raíz del repo:
#   bash scripts/e2e-local.sh            (levanta Supabase, resetea con el seed, compila y prueba)
#   KEEP_DB=1 bash scripts/e2e-local.sh  (no resetea la base antes de probar)
# Reporte: e2e-report/html/index.html  ·  capturas: e2e-report/capturas/
# Compatible con bash 3.2 (macOS).
set -euo pipefail
SB="${SUPABASE_CLI:-npx --yes supabase@3.4.0}"

docker info >/dev/null 2>&1 || { echo "Docker no está en marcha. Abre Docker Desktop y vuelve a lanzar."; exit 1; }
[ -f AGENTS.md ] || { echo "Lánzalo desde la raíz del repo soloandcrew."; exit 1; }

$SB start -x realtime,imgproxy,edge-runtime,logflare,vector,studio,mailpit,supavisor
[ "${KEEP_DB:-0}" = 1 ] || $SB db reset

ENVF="$(mktemp)"
$SB status -o env > "$ENVF"
val() { grep "^$1=" "$ENVF" | head -1 | cut -d= -f2- | tr -d '"'; }
NEXT_PUBLIC_SUPABASE_URL="$(val API_URL)"
NEXT_PUBLIC_SUPABASE_ANON_KEY="$(val ANON_KEY)"
SUPABASE_TEST_SERVICE_ROLE_KEY="$(val SERVICE_ROLE_KEY)"
export NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_TEST_SERVICE_ROLE_KEY
rm -f "$ENVF"

npx playwright install chromium
mkdir -p e2e-report/capturas
# Las variables del proceso ganan a .env.local: el build de prueba apunta al Supabase local.
npx playwright test "$@"
```

### `e2e/LEEME.md`

````markdown
# Pruebas E2E (Playwright)

Un navegador Chromium real recorre la app como lo haría una persona: entra, crea una tarea,
registra una conversación, aprueba propuestas, abre documentos, tableros, pizarra y editor.

## Correrlas en tu Mac

Requisito: Docker Desktop abierto. Desde la raíz del repo:

```bash
npm run e2e
```

Hace todo: levanta Supabase local, lo deja limpio con el seed, compila la app apuntando a esa
base (puerto 3100) y corre las pruebas. Reporte: `e2e-report/html/index.html`. Capturas: `e2e-report/capturas/`.

Para verlas paso a paso con el navegador visible: `npx playwright test --headed` (con las variables de abajo ya exportadas)
o `npm run e2e:ui`.

## Cómo entran sin Google

`e2e/auth.ts` pone una contraseña de prueba a los usuarios del seed (owner, employee, contractor, viewer)
con la service role del stack local y crea las cookies de sesión de `@supabase/ssr`. Se niega a correr si
`NEXT_PUBLIC_SUPABASE_URL` no es `127.0.0.1` o `localhost`: nunca toca la base de la nube.

Variables (las pone `scripts/e2e-local.sh` desde `supabase status -o env`):
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_TEST_SERVICE_ROLE_KEY`.
Opcionales: `E2E_BASE_URL` (usar una app ya levantada), `E2E_OUT` (carpeta del reporte).

## Pruebas marcadas con test.fail

Documentan un fallo conocido. Mientras el fallo exista, cuentan como «pasada». Cuando alguien lo arregle,
la prueba fallará diciendo que pasó de forma inesperada: entonces quita el `test.fail`.
````
