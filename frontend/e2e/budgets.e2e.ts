import { expect, test } from "@playwright/test";

test("create, change and delete a budget", async ({ page }) => {
  await page.goto("/budgets");
  await page.getByRole("button", { name: "Neues Budget" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Kategorie").click();
  await page.getByLabel("Kategorie suchen").fill("Drogerie");
  await page.getByRole("button", { name: "Drogerie", exact: true }).click();
  await dialog.getByLabel("Betrag pro Monat").fill("50");
  await dialog.getByRole("button", { name: "Budget anlegen" }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole("listitem").filter({ hasText: "Drogerie" });
  await expect(row).toContainText("50,00 €");

  await row.getByRole("button", { name: "Drogerie bearbeiten" }).click();
  await dialog.getByLabel("Betrag pro Monat").fill("75,50");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(row).toContainText("75,50 €");

  await row.getByRole("button", { name: "Drogerie löschen" }).click();
  await dialog.getByRole("button", { name: "Löschen" }).click();
  await expect(row).toHaveCount(0);
});
