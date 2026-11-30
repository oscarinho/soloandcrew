import { defineConfig, devices } from "@playwright/test";

// E2E contra la app real + Supabase local (supabase start). Ver e2e/LEEME.md.
// Si E2E_BASE_URL no está, Playwright compila y levanta la app en el puerto 3100
// (no el 3000, para no reutilizar por error un `npm run dev` que apunte a la nube).
const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const outDir = process.env.E2E_OUT ?? "e2e-report";

export default defineConfig({
  testDir: "e2e",
  // Las pruebas escriben en la misma base: en serie, un solo worker.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: `${outDir}/artefactos`,
  reporter: [["list"], ["html", { outputFolder: `${outDir}/html`, open: "never" }]],
  use: {
    baseURL,
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    screenshot: "on",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run build && npx next start -p 3100", url: `${baseURL}/login`, timeout: 300_000, reuseExistingServer: false },
});
