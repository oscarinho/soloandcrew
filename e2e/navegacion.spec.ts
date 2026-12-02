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
  const nav = page.getByRole("navigation", { name: "Secciones del espacio" });
  await expect(nav.getByText("Conocimiento", { exact: true })).toBeVisible();
  await expect(nav.locator("details")).toHaveCount(0);
  for (const [i, name] of SECTIONS.entries()) {
    // «Aprobaciones» puede llevar contador: su nombre accesible es «Aprobaciones, N pendientes».
    const link = name === "Aprobaciones"
      ? nav.getByRole("link", { name: /^Aprobaciones(, \d+ pendientes?)?$/ })
      : nav.getByRole("link", { name, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    if (name === "Aprobaciones") await expect(link).toBeVisible();
    await settled(page);
    await expect(page.locator("main h1").first(), `sección ${name}`).toBeVisible();
    await expect(page.getByText(/No se pudieron cargar|Application error|Something went wrong/i)).toHaveCount(0);
    await shot(page, info, `10-nav-${String(i).padStart(2, "0")}-${name}`);
  }
  check();
});

test("en 390 px las pestañas abren la sección activa y Más abre la hoja agrupada", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/espacio");
  const tabs = page.getByRole("navigation", { name: "Navegación rápida" });
  await expect(tabs.getByRole("link")).toHaveText(["Hoy", "Tareas", "Calendario", "Crear"]);
  await expect(tabs.getByRole("link", { name: "Hoy" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Tareas" }).click();
  await expect(tabs.getByRole("link", { name: "Tareas" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("main").getByRole("link", { name: /Nueva tarea/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Secciones del espacio" })).toHaveCount(0);
  await tabs.getByRole("button", { name: "Más" }).click();
  const sheet = page.getByRole("dialog", { name: "Más" });
  await expect(sheet.getByRole("heading", { name: "Conocimiento" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Tareas" })).toHaveAttribute("aria-current", "page");
  await expect.poll(async () => (await sheet.boundingBox())?.x).toBe(0);
  await shot(page, info, "10-nav-movil-mas");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(tabs.getByRole("button", { name: "Más" })).toBeFocused();
  await tabs.getByRole("button", { name: "Más" }).click();
  await sheet.getByRole("link", { name: "Ajustes" }).click();
  await expect(page).toHaveURL(/\/espacio\/ajustes$/);
  await expect(sheet).toBeHidden();
  const padding = await page.locator("main").evaluate((main) => parseFloat(getComputedStyle(main).paddingBottom));
  expect(padding).toBeGreaterThanOrEqual((await tabs.boundingBox())?.height ?? Infinity);
  await shot(page, info, "10-nav-movil-ajustes");
});
