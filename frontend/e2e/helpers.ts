import { expect, type Locator, type Page } from "@playwright/test";

/** Fictional login from backend/app/demo.py; the password is set in playwright.config.ts. */
export const DEMO = { email: "demo@example.org", password: "demo-password-1234" };

export async function login(page: Page, password = DEMO.password): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("E-Mail").fill(DEMO.email);
  await page.getByLabel("Passwort").fill(password);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
}

/** Radix selects are a button with a list of options, not a native select. */
export async function choose(scope: Locator, label: string, option: string): Promise<void> {
  await scope.getByLabel(label, { exact: true }).click();
  await scope.page().getByRole("option", { name: option, exact: true }).click();
}

export async function createAccount(page: Page, name: string, opening = "0"): Promise<void> {
  await page.goto("/accounts");
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Anfangssaldo").fill(opening);
  await dialog.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(dialog).toBeHidden();
}
