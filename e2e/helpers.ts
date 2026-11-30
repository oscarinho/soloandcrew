import { expect, type Page, type TestInfo } from "@playwright/test";

// Falla la prueba si la página lanza un error de JS no capturado.
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return () => expect(errors, `errores de JS en la página: ${errors.join(" | ")}`).toEqual([]);
}

export async function shot(page: Page, info: TestInfo, name: string) {
  const dir = process.env.E2E_OUT ?? "e2e-report";
  await page.screenshot({ path: `${dir}/capturas/${name}.png`, fullPage: true });
}

export const uniq = (p: string) => `${p} ${Date.now().toString(36)}`;

export function isoDaysFromNow(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

// Espera a que terminen los Suspense (sin «Cargando…») antes de afirmar ausencias.
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Cargando…")).toHaveCount(0, { timeout: 15_000 });
}
