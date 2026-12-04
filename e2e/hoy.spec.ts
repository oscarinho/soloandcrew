import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { admin, loginAs } from "./auth";
import { shot, trackErrors } from "./helpers";

const title = "Revisar el borrador de prueba";

async function createProposal() {
  const db = admin();
  const id = randomUUID();
  const { error } = await db.from("change_proposal").insert({
    id,
    workspace_id: "00000000-0000-0000-0000-0000000000b1",
    proposal_type: "content",
    resource_type: "project",
    resource_id: "00000000-0000-0000-0000-0000000000f1",
    proposed_by: "00000000-0000-0000-0000-0000000000c3",
    proposed_via_agent_grant: "00000000-0000-0000-0000-0000000000e3",
    payload: { after: { title } },
    created_at: "2026-01-01T00:00:00Z",
  });
  if (error) throw error;
  return async () => {
    const { error } = await db.from("change_proposal").delete().eq("id", id);
    if (error) throw error;
  };
}

test("el dueño aprueba desde Hoy y conserva la captura de conversaciones", async ({ page, context }, info) => {
  await loginAs(context, "owner");
  const cleanup = await createProposal();
  const check = trackErrors(page);
  try {
    await page.goto("/espacio");
    const proposed = page.getByRole("region", { name: "Tu agente propone" });
    await expect(proposed.getByText(title)).toBeVisible();
    await expect(page.getByRole("region", { name: "Registrar conversación" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Seguimientos con personas" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Lo importante hoy" })).toBeVisible();
    await shot(page, info, "12-hoy-owner");
    await proposed.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Aprobar" }).click();
    await expect(page).toHaveURL(/\/aprobaciones\?ok=approved/);
    await expect(page.getByText("Propuesta aprobada. Quedó en auditoría.")).toBeVisible();
    check();
  } finally {
    await cleanup();
  }
});

test("el viewer revisa las propuestas visibles y conserva el ancho en móvil", async ({ page, context }, info) => {
  await loginAs(context, "viewer");
  const cleanup = await createProposal();
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/espacio");
    const proposed = page.getByRole("region", { name: "Tu agente propone" });
    await expect(proposed.getByRole("listitem").filter({ hasText: title }).getByRole("link", { name: "Revisar" })).toBeVisible();
    await expect(proposed.getByRole("button", { name: /Aprobar|Rechazar/ })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await shot(page, info, "12-hoy-viewer");
  } finally {
    await cleanup();
  }
});
