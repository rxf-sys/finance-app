import type { InvestmentKind, InvestmentPosition } from "@/api/client";

export const INVESTMENT_KIND_LABEL: Record<InvestmentKind, string> = {
  stock: "Aktien",
  etf: "ETFs",
  fund: "Fonds",
  bond: "Anleihen",
  crypto: "Krypto",
  other: "Sonstiges",
};

export const INVESTMENT_KIND_COLOR: Record<InvestmentKind, string> = {
  stock: "chart-1",
  etf: "chart-2",
  fund: "chart-3",
  bond: "chart-4",
  crypto: "chart-5",
  other: "chart-8",
};

const GROUPED = /^[1-9]\d{0,2}(\.\d{3})+$/;

/**
 * "1.234,5" -> "1234.5": German input to the decimal string the API takes, so no digit is lost in a
 * float. A lone dot groups thousands only where money input would read it so too, but "0.125" is a
 * fraction. Returns null for anything that is not a positive number with at most 8 decimals.
 */
export function parseQuantity(input: string): string | null {
  let text = input.replace(/\s/g, "");
  const comma = text.indexOf(",");
  if (comma >= 0) {
    const whole = text.slice(0, comma);
    if (whole.includes(".") && !GROUPED.test(whole)) return null;
    text = `${whole.replaceAll(".", "")}.${text.slice(comma + 1)}`;
  } else if (GROUPED.test(text)) {
    text = text.replaceAll(".", "");
  }
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(text) || !/[1-9]/.test(text)) return null;
  return text;
}

/** "12.50000000" -> "12,5", without grouping, so it can be typed back in. */
export function formatQuantity(quantity: string): string {
  const [whole, fraction = ""] = quantity.split(".");
  const rest = fraction.replace(/0+$/, "");
  return rest ? `${whole},${rest}` : whole;
}

const PERCENT = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

/** "+12,5 %"; null when nothing was paid, because there is no percentage of zero. */
export function gainPercent(investedCents: number, valueCents: number): string | null {
  if (investedCents === 0) return null;
  return `${PERCENT.format(((valueCents - investedCents) / investedCents) * 100)} %`;
}

export type DepotSummary = {
  investedCents: number;
  valueCents: number;
  /** Share of each kind in the total value, largest first; empty kinds are left out. */
  kinds: { kind: InvestmentKind; valueCents: number; percent: number }[];
};

export function summarize(
  positions: Pick<InvestmentPosition, "kind" | "invested_cents" | "value_cents">[],
): DepotSummary {
  const byKind = new Map<InvestmentKind, number>();
  let investedCents = 0;
  let valueCents = 0;
  for (const position of positions) {
    investedCents += position.invested_cents;
    valueCents += position.value_cents;
    byKind.set(position.kind, (byKind.get(position.kind) ?? 0) + position.value_cents);
  }
  const kinds = [...byKind]
    .filter(([, value]) => value > 0)
    .map(([kind, value]) => ({ kind, valueCents: value, percent: Math.round((value / valueCents) * 100) }))
    .sort((a, b) => b.valueCents - a.valueCents);
  return { investedCents, valueCents, kinds };
}
