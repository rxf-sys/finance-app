import { expect, test } from "@playwright/test";

test("an invited member sees shared accounts but no private ones", async ({ page, browser, baseURL }) => {
  await page.goto("/accounts");
  await expect(page.getByRole("link", { name: /^Kreditkarte/ })).toBeVisible();

  await page.goto("/household");
  await page.getByLabel("E-Mail").fill("kim@example.org");
  await page.getByRole("button", { name: "Link erstellen" }).click();
  const url = (await page.getByText(`${baseURL}/`).textContent()) ?? "";

  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const guest = await context.newPage();
  await guest.goto(url);
  await guest.getByLabel("Dein Name").fill("Kim Beispiel");
  await guest.getByLabel("Passwort", { exact: true }).fill("another-password-1234");
  await guest.getByLabel("Passwort wiederholen").fill("another-password-1234");
  await guest.locator("button[type=submit]").click();
  await expect(guest).toHaveURL("/security");

  await guest.goto("/accounts");
  await expect(guest.getByRole("link", { name: /^Girokonto/ })).toBeVisible();
  await expect(guest.getByRole("link", { name: /^Kreditkarte/ })).toHaveCount(0);
  await context.close();
});
