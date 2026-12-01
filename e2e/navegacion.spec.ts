import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { settled, shot, trackErrors } from "./helpers";

// Todas las secciones de la barra lateral cargan sin error para el dueño.
const IN_MORE = new Set(["Marca", "Páginas", "Editor", "Pizarra"]);
const SECTIONS = ["Hoy", "Personas", "Tareas", "Calendario", "Contenido", "Marca", "Páginas", "Editor", "Pizarra", "Aprobaciones", "Ajustes"];

test("el dueño recorre todas las secciones", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  const check = trackErrors(page);
  await page.goto("/espacio");
  await expect(page.getByText("Dueño de prueba").first()).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Secciones del espacio" });
  const more = nav.locator("details").filter({ hasText: "Más" });
  await expect(more).toHaveJSProperty("open", false);
  for (const [i, name] of SECTIONS.entries()) {
    // «Aprobaciones» puede llevar contador: su nombre accesible es «Aprobaciones, N pendientes».
    const link = name === "Aprobaciones"
      ? nav.getByRole("link", { name: /^Aprobaciones(, \d+ pendientes?)?$/ })
      : nav.getByRole("link", { name, exact: true });
    if (IN_MORE.has(name) && !(await more.evaluate((details: HTMLDetailsElement) => details.open))) {
      await more.locator("summary").click();
    }
    await link.click();
    if (IN_MORE.has(name)) {
      await expect(more).toHaveJSProperty("open", true);
      await expect(link).toHaveAttribute("aria-current", "page");
    }
    if (name === "Aprobaciones") await expect(link).toBeVisible();
    await settled(page);
    await expect(page.locator("main h1").first(), `sección ${name}`).toBeVisible();
    await expect(page.getByText(/No se pudieron cargar|Application error|Something went wrong/i)).toHaveCount(0);
    await shot(page, info, `10-nav-${String(i).padStart(2, "0")}-${name}`);
  }
  check();
});
