import { Banknote, CreditCard, HandCoins, Landmark, type LucideIcon, PiggyBank, Wallet } from "lucide-react";
import type { AccountKind, AccountVisibility } from "@/api/client";
import { formatMoneyInput, parseMoneyInput } from "./money";

export const ACCOUNT_KIND_ICON: Record<AccountKind, LucideIcon> = {
  giro: Landmark,
  credit_card: CreditCard,
  savings: PiggyBank,
  cash: Banknote,
  loan: HandCoins,
  other: Wallet,
};

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  giro: "Girokonto",
  credit_card: "Kreditkarte",
  savings: "Sparkonto",
  cash: "Bargeld",
  loan: "Kredit",
  other: "Sonstiges",
};

export const VISIBILITY_LABEL: Record<AccountVisibility, string> = {
  private: "Privat",
  shared: "Geteilt",
};

/** "DE89370400440532013000" -> "DE89 3704 0044 0532 0130 00" */
export function formatIban(iban: string): string {
  return iban.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");
}

// ------------------------------------------------------------------ loans

const MAX_RATE_BP = 10_000;

/** 345 -> "3,45", for pre-filling an input. A percentage with two decimals is a basis point count. */
export function formatRateInput(basisPoints: number): string {
  return formatMoneyInput(basisPoints);
}

/** "3,45 %" -> 345; null when empty or not a rate between 0 and 100 %. */
export function parseRateInput(input: string): number | null {
  const basisPoints = parseMoneyInput(input.replace("%", ""));
  return basisPoints !== null && basisPoints >= 0 && basisPoints <= MAX_RATE_BP ? basisPoints : null;
}

/** 27 -> "2 Jahre, 3 Monate" */
export function durationText(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    ...(years > 0 ? [`${years} ${years === 1 ? "Jahr" : "Jahre"}`] : []),
    ...(rest > 0 || years === 0 ? [`${rest} ${rest === 1 ? "Monat" : "Monate"}`] : []),
  ];
  return parts.join(", ");
}
