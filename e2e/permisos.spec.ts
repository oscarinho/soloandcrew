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
