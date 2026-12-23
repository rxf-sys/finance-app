import { expect, test } from "@playwright/test";
import { choose, createAccount } from "./helpers.ts";

test("record a booking by hand and see it in the balance", async ({ page }) => {
  await createAccount(page, "Haushaltskasse", "100");

  await page.goto("/transactions");
  await page.getByRole("button", { name: "Buchung erfassen" }).click();
  const dialog = page.getByRole("dialog");
  await choose(dialog, "Konto", "Haushaltskasse");
  await dialog.getByLabel("Betrag").fill("12,34");
  await dialog.getByLabel("Gegenpartei").fill("Marktstand Beispiel");
  await dialog.getByLabel("Kategorie").click();
  await page.getByLabel("Kategorie suchen").fill("Supermarkt");
  await page.getByRole("button", { name: "Supermarkt", exact: true }).click();
  await dialog.getByRole("button", { name: "Buchung speichern" }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole("row").filter({ hasText: "Marktstand Beispiel" });
  await expect(row).toContainText("-12,34 €");
  await expect(row).toContainText("Supermarkt");

  await page.goto("/accounts");
  await expect(page.getByRole("listitem").filter({ hasText: "Haushaltskasse" })).toContainText("87,66 €");
});

test("change the category of a booking", async ({ page }) => {
  await page.goto("/transactions?period=all&q=Kinowelt");
  const row = page.getByRole("row").filter({ hasText: "Kinowelt Stream" }).first();
  await row.getByRole("button", { name: "Kategorie ändern" }).click();
  await page.getByLabel("Kategorie suchen").fill("Sport");
  await page.getByRole("button", { name: "Sport", exact: true }).click();
  await expect(row).toContainText("Sport");
  await page.reload();
  await expect(row).toContainText("Sport");
});
