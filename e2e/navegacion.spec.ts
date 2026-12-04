import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";
import { settled, shot, trackErrors } from "./helpers";

const MENU = ["Hoy", "Aprobaciones", "Tareas", "Personas", "Contenido"];
const APPROVALS = /^Aprobaciones(, \d+ pendientes?)?$/;
const TOOLS = [
  ["Calendario", "calendario"], ["Tableros", "tableros"], ["Editor", "editor"], ["Pizarra", "pizarra"],
  ["Generación", "generacion"], ["Biblioteca", "biblioteca"], ["Documentos", "documentos"], ["Páginas", "paginas"],
  ["Marca", "marca"], ["Identidad", "identidad"],
];

test("el dueño navega por las cinco secciones y encuentra las diez herramientas en Ajustes", async ({ page, context }, info) => {
  test.setTimeout(120_000);
  await loginAs(context, "owner");
  const check = trackErrors(page);
  await page.goto("/espacio");
  await expect(page.getByText("Dueño de prueba").first()).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Secciones del espacio" });
  await expect(nav.getByRole("link")).toHaveCount(5);
  await expect(nav.locator("details")).toHaveCount(0);
  for (const name of MENU) {
    const link = name === "Aprobaciones" ? nav.getByRole("link", { name: APPROVALS }) : nav.getByRole("link", { name, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await settled(page);
    await expect(page.locator("main h1").first(), `sección ${name}`).toBeVisible();
    await expect(page.getByText(/No se pudieron cargar|Application error|Something went wrong/i)).toHaveCount(0);
  }
  const avatar = page.getByLabel("Menú de la cuenta").filter({ visible: true });
  await expect(avatar).toHaveCount(1);
  await avatar.click();
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await expect(page).toHaveURL(/\/espacio\/ajustes$/);
  await page.locator("main").getByRole("link", { name: "Más herramientas" }).click();
  await expect(page.locator("main").getByRole("link")).toHaveText(TOOLS.map(([label]) => label));
  for (const [name, route] of TOOLS) {
    await page.goto(`/espacio/${route}`);
    await settled(page);
    await expect(page.locator("main h1").first(), `herramienta ${name}`).toBeVisible();
    await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Más herramientas" })).toHaveAttribute("href", "/espacio/ajustes/herramientas");
    await expect(page.getByText(/No se pudieron cargar|Application error|Something went wrong/i)).toHaveCount(0);
  }
  await shot(page, info, "10-nav-herramienta");
  check();
});

test("en 390 px las cinco pestañas son táctiles y Ajustes abre desde el avatar", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/espacio");
  const tabs = page.getByRole("navigation", { name: "Navegación rápida" });
  await expect(tabs.getByRole("link")).toHaveCount(5);
  for (const name of MENU) {
    const tab = name === "Aprobaciones" ? tabs.getByRole("link", { name: APPROVALS }) : tabs.getByRole("link", { name, exact: true });
    const size = await tab.boundingBox();
    expect(size?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(size?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
  await expect(tabs.getByRole("button", { name: "Más" })).toHaveCount(0);
  await expect(tabs.getByRole("link", { name: "Hoy" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const padding = await page.locator("main").evaluate((main) => parseFloat(getComputedStyle(main).paddingBottom));
  expect(padding).toBeGreaterThanOrEqual((await tabs.boundingBox())?.height ?? Infinity);
  await page.setViewportSize({ width: 360, height: 844 });
  const approvals = tabs.getByRole("link", { name: APPROVALS });
  expect(await approvals.evaluate((link) => link.scrollWidth)).toBeLessThanOrEqual(
    await approvals.evaluate((link) => link.clientWidth),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await tabs.getByRole("link", { name: "Tareas" }).click();
  await expect(tabs.getByRole("link", { name: "Tareas" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("main").getByRole("link", { name: /Nueva tarea/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Secciones del espacio" })).toHaveCount(0);
  const avatar = page.getByLabel("Menú de la cuenta").filter({ visible: true });
  await expect(avatar).toHaveCount(1);
  await avatar.click();
  await page.getByRole("link", { name: "Ajustes", exact: true }).click();
  await expect(page).toHaveURL(/\/espacio\/ajustes$/);
  await page.locator("main").getByRole("link", { name: "Más herramientas" }).click();
  await expect(page.locator("main").getByRole("heading", { name: "Más herramientas" })).toBeVisible();
  await shot(page, info, "10-nav-movil-ajustes");
});
