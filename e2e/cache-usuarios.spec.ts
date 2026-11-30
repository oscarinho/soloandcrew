import { expect, test, type Page } from "@playwright/test";
import { admin, loginAs } from "./auth";
import { isoDaysFromNow, settled, uniq } from "./helpers";

// Revisión C6: con cacheComponents (y tras F1, connection()) los datos por
// usuario no se cruzan entre sesiones que piden las mismas rutas a la vez.
const WORKSPACE = "00000000-0000-0000-0000-0000000000b1";
const OWNER_MEMBERSHIP = "00000000-0000-0000-0000-0000000000c1";
const VIEWER_MEMBERSHIP = "00000000-0000-0000-0000-0000000000c4";

test("el lector nunca ve la tarea del dueño (peticiones intercaladas)", async ({ browser }) => {
  const ownerTitle = uniq("Solo dueño E2E");
  const viewerTitle = uniq("Solo lector E2E");
  const db = admin();
  const { data, error } = await db
    .from("task")
    .insert([
      { workspace_id: WORKSPACE, title: ownerTitle, due_on: isoDaysFromNow(0), assignee_membership_id: OWNER_MEMBERSHIP },
      { workspace_id: WORKSPACE, title: viewerTitle, due_on: isoDaysFromNow(0), assignee_membership_id: VIEWER_MEMBERSHIP },
    ])
    .select("id");
  if (error) throw error;
  const ids = (data ?? []).map((r) => r.id);

  const ownerCtx = await browser.newContext();
  const viewerCtx = await browser.newContext();
  try {
    await loginAs(ownerCtx, "owner");
    await loginAs(viewerCtx, "viewer");
    const owner = await ownerCtx.newPage();
    const viewer = await viewerCtx.newPage();

    const visit = async (page: Page, path: string) => {
      await page.goto(path);
      await settled(page);
      return page.content();
    };

    for (let round = 0; round < 3; round++) {
      for (const path of ["/espacio", "/espacio/tareas"]) {
        const [, viewerHtml] = await Promise.all([visit(owner, path), visit(viewer, path)]);
        expect(viewerHtml, `${path} (vuelta ${round + 1})`).not.toContain(ownerTitle);
        await expect(viewer.getByText(viewerTitle).first()).toBeVisible();
      }
    }
  } finally {
    await ownerCtx.close();
    await viewerCtx.close();
    if (ids.length) await db.from("task").delete().in("id", ids);
  }
});
