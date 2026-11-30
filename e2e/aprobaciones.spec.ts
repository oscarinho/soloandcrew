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
  // F1: la bandeja no enseña ids crudos («project 00000000»).
  await expect(page.locator("body")).not.toContainText(/\b(client|project) [0-9a-f]{8}\b/);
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
