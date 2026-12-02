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
  await page.getByRole("region", { name: "Registrar conversación" })
    .getByRole("link", { name: "Carla Sin Empresa", exact: true }).click();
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
