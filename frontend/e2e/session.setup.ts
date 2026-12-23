import { expect, test } from "@playwright/test";
import { login } from "./helpers.ts";

test("log in once for all tests", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
  await page.context().storageState({ path: "test-results/session.json" });
});
