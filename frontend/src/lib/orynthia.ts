import type { components } from "@/api/schema";

export type V1Analysis = components["schemas"]["V1AnalyzeOut"];
export type V1AccountRef = components["schemas"]["V1AccountRef"];
type V1ImportRequest = components["schemas"]["V1ImportRequest"];

/** Header names that only the export of Orynthia v1 has together. */
const SIGNATURE = ["Kategorie", "Gegenpartei", "IBAN Gegenpartei", "Konto", "Bank"];

export function isOrynthiaExport(headers: string[]): boolean {
  return SIGNATURE.every((name) => headers.includes(name));
}

/** Stable key of an old account; name, bank and IBAN together identify it. */
export function sourceKey(source: V1AccountRef): string {
  return JSON.stringify([source.name, source.bank, source.iban]);
}

export type Mapping = {
  /** sourceKey -> account id; null leaves the old account out. */
  accounts: Record<string, string | null>;
  /** Old category name -> category id; null leaves the bookings to the rules. */
  categories: Record<string, string | null>;
};

export function suggestedMapping(analysis: V1Analysis): Mapping {
  return {
    accounts: Object.fromEntries(analysis.accounts.map((a) => [sourceKey(a.source), a.suggested_account_id])),
    categories: Object.fromEntries(analysis.categories.map((c) => [c.name, c.suggested_category_id])),
  };
}

export function mappedRequest(
  analysis: V1Analysis,
  mapping: Mapping,
): Pick<V1ImportRequest, "accounts" | "categories"> {
  return {
    accounts: analysis.accounts.flatMap(({ source }) => {
      const id = mapping.accounts[sourceKey(source)];
      return id ? [{ source, account_id: id }] : [];
    }),
    categories: analysis.categories.flatMap(({ name }) => {
      const id = mapping.categories[name];
      return id ? [{ name, category_id: id }] : [];
    }),
  };
}

/** How many bookings of the file go into a mapped account. */
export function mappedRows(analysis: V1Analysis, mapping: Mapping): number {
  return analysis.accounts.reduce(
    (sum, a) => (mapping.accounts[sourceKey(a.source)] ? sum + a.rows : sum),
    0,
  );
}
