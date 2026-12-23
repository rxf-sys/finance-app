import { expect, test } from "@playwright/test";
import { choose, createAccount } from "./helpers.ts";

const CSV = [
  "Buchungstag;Wertstellung;Auftraggeber/Empfänger;IBAN;Verwendungszweck;Betrag",
  "01.12.2026;01.12.2026;Buchladen Muster;;Rechnung 17;-24,90",
  "03.12.2026;03.12.2026;Erika Beispiel;;Fahrgeld zurück;1.015,00",
].join("\n");

test("import a CSV file, a second time everything is a duplicate", async ({ page }) => {
  await createAccount(page, "Importkonto");

  async function upload() {
    await page.goto("/import");
    await choose(page.locator("main"), "Konto", "Importkonto");
    await page
      .getByLabel("CSV-Datei auswählen")
      .setInputFiles({ name: "umsaetze.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
    await page.getByRole("button", { name: "Vorschau laden" }).click();
    await expect(page.getByText("Noch nichts gespeichert.")).toBeVisible();
  }

  await upload();
  await page.getByRole("button", { name: "2 Buchungen importieren" }).click();
  await expect(page.getByText("Import abgeschlossen")).toBeVisible();
  await page.getByRole("link", { name: "Buchungen ansehen" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Buchladen Muster" })).toContainText("-24,90 €");
  await expect(page.getByRole("row").filter({ hasText: "Erika Beispiel" })).toContainText("1.015,00 €");

  await upload();
  await expect(page.getByText("Alle Zeilen sind bereits vorhanden")).toBeVisible();
  await expect(page.getByRole("button", { name: "0 Buchungen importieren" })).toBeDisabled();
});
