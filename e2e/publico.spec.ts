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
