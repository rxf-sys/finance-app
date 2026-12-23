import { expect, test } from "@playwright/test";
import { login } from "./helpers.ts";

test.use({ storageState: { cookies: [], origins: [] } });

test("pages need a login", async ({ page }) => {
  await page.goto("/transactions");
  await expect(page).toHaveURL("/login");
});

test("a wrong password is refused", async ({ page }) => {
  await login(page, "not-the-password");
  await expect(page.getByText("E-Mail oder Passwort falsch.")).toBeVisible();
  await expect(page).toHaveURL("/login");
});

test("log in and out", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { level: 1, name: "Übersicht" })).toBeVisible();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/");
  await expect(page).toHaveURL("/login");
});
