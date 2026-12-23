import { expect, test } from "@playwright/test";

const PAGES = {
  "/": "Übersicht",
  "/transactions": "Buchungen",
  "/contracts": "Verträge",
  "/budgets": "Budgets",
  "/forecast": "Prognose",
  "/goals": "Sparziele",
  "/depot": "Depot",
  "/savings": "Sparpotenzial",
  "/reports": "Berichte",
  "/accounts": "Konten",
  "/bank": "Bankverbindungen",
  "/import": "Import",
  "/import/orynthia": "Aus Orynthia v1 übernehmen",
  "/categories": "Kategorien & Regeln",
  "/household": "Haushalt Musterhaushalt",
  "/security": "Sicherheit",
  "/more": "Mehr",
};

for (const [path, heading] of Object.entries(PAGES)) {
  test(`${path} opens without errors and fits the screen`, async ({ page }) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      // Failed requests are judged by their status below.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
        problems.push(message.text());
      }
    });
    page.on("response", (response) => {
      // 503 is how the API says that bank sync or push is not set up, as in this test.
      if (response.status() >= 400 && response.status() !== 503) {
        problems.push(`${response.status()} ${response.url()}`);
      }
    });

    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");

    expect(problems).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "horizontal overflow in pixels").toBeLessThanOrEqual(0);
  });
}
