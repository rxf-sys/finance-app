import { describe, expect, it } from "vitest";
import {
  isOrynthiaExport,
  mappedRequest,
  mappedRows,
  sourceKey,
  suggestedMapping,
  type V1Analysis,
} from "./orynthia";

const GIRO = { name: "Giro", bank: "Musterbank", iban: "DE89370400440532013000" };
const GIRO_AGAIN = { ...GIRO, name: "Giro neu" };

const ANALYSIS: V1Analysis = {
  rows_total: 13,
  errors_total: 0,
  errors: [],
  accounts: [
    {
      source: GIRO,
      rows: 10,
      sum_cents: 100,
      first_date: "2026-01-01",
      last_date: "2026-02-01",
      suggested_account_id: "a1",
    },
    {
      source: GIRO_AGAIN,
      rows: 3,
      sum_cents: 5,
      first_date: "2026-01-01",
      last_date: "2026-02-01",
      suggested_account_id: null,
    },
  ],
  categories: [
    { name: "Lebensmittel", rows: 8, suggested_category_id: "c1" },
    { name: "Bildung", rows: 2, suggested_category_id: null },
  ],
};

describe("isOrynthiaExport", () => {
  it("recognizes the export and leaves bank files alone", () => {
    const v1 =
      "Datum;Betrag;Währung;Typ;Kategorie;Verwendungszweck;Gegenpartei;IBAN Gegenpartei;Konto;Bank;IBAN";
    expect(isOrynthiaExport(v1.split(";"))).toBe(true);
    expect(isOrynthiaExport(["Buchungstag", "Betrag", "Kategorie", "IBAN"])).toBe(false);
  });
});

describe("mapping", () => {
  it("starts with the suggestions and sends only what is mapped", () => {
    const mapping = suggestedMapping(ANALYSIS);
    expect(mappedRequest(ANALYSIS, mapping)).toEqual({
      accounts: [{ source: GIRO, account_id: "a1" }],
      categories: [{ name: "Lebensmittel", category_id: "c1" }],
    });
    expect(mappedRows(ANALYSIS, mapping)).toBe(10);
  });

  it("tells apart old accounts that share an IBAN", () => {
    expect(sourceKey(GIRO)).not.toBe(sourceKey(GIRO_AGAIN));
    const mapping = suggestedMapping(ANALYSIS);
    mapping.accounts[sourceKey(GIRO_AGAIN)] = "a1";
    expect(mappedRows(ANALYSIS, mapping)).toBe(13);
    expect(mappedRequest(ANALYSIS, mapping).accounts).toHaveLength(2);
  });
});
