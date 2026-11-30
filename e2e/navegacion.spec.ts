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
