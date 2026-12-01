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
  const firstColumn = page.getByRole("region", { name: "Por hacer", exact: true });
  const destination = page.getByRole("region", { name: "En curso", exact: true });
  await expect(page.getByRole("region", { name: "Hecho", exact: true })).toBeVisible();
  await firstColumn.locator("summary").filter({ hasText: /^Añadir tarjeta$/ }).click();
  const firstColumnForm = firstColumn.locator("form", { has: page.getByRole("button", { name: "Añadir tarjeta" }) });
  await firstColumnForm.locator('input[name="title"]').fill(card);
  await firstColumnForm.getByRole("button", { name: "Añadir tarjeta" }).click();
  const cardButton = page.getByRole("button", { name: card, exact: true });
  await expect(firstColumn.getByRole("button", { name: card, exact: true })).toBeVisible();
  await cardButton.dragTo(destination.getByText("No hay tarjetas"));
  await expect(destination.getByRole("button", { name: card, exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(destination.getByRole("button", { name: card, exact: true })).toBeVisible();
  await expect(firstColumn.getByText("No hay tarjetas")).toBeVisible();
  await shot(page, info, "51-tablero");
  await cardButton.click();
  const detail = page.getByRole("dialog", { name: card });
  await expect(detail.getByLabel("Título")).toHaveValue(card);
  await expect(detail.getByLabel("Descripción")).toBeVisible();
  await expect(detail.getByLabel("Fecha límite")).toBeVisible();
  await expect(detail.getByLabel("Etiquetas separadas por comas")).toBeVisible();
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
