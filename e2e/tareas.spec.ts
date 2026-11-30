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
