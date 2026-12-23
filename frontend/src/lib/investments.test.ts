import { describe, expect, it } from "vitest";
import { formatQuantity, gainPercent, parseQuantity, summarize } from "./investments";

describe("quantities", () => {
  it("reads German numbers without losing digits", () => {
    expect(parseQuantity("12,5")).toBe("12.5");
    expect(parseQuantity("1.234,00000001")).toBe("1234.00000001");
    expect(parseQuantity("1.234")).toBe("1234");
    expect(parseQuantity("0.125")).toBe("0.125");
    expect(parseQuantity(" 3 ")).toBe("3");
  });

  it("rejects what is no quantity", () => {
    for (const text of ["", "0", "0,00", "-1", "1,", ",5", "1,123456789", "1.23,4", "abc", "1,2,3"]) {
      expect(parseQuantity(text), text).toBeNull();
    }
  });

  it("shows a stored quantity so that it can be typed back in", () => {
    expect(formatQuantity("12.50000000")).toBe("12,5");
    expect(formatQuantity("1234.00000000")).toBe("1234");
    expect(formatQuantity("100")).toBe("100");
    expect(parseQuantity(formatQuantity("0.12345678"))).toBe("0.12345678");
  });
});

describe("gainPercent", () => {
  it("shows the sign and one decimal", () => {
    expect(gainPercent(100_000, 112_500)).toBe("+12,5 %");
    expect(gainPercent(100_000, 90_000)).toBe("-10,0 %");
    expect(gainPercent(100_000, 100_000)).toBe("0,0 %");
    expect(gainPercent(0, 100)).toBeNull();
  });
});

describe("summarize", () => {
  it("adds up positions and shares per kind", () => {
    const summary = summarize([
      { kind: "stock", invested_cents: 100, value_cents: 100 },
      { kind: "etf", invested_cents: 500, value_cents: 700 },
      { kind: "etf", invested_cents: 100, value_cents: 200 },
      { kind: "crypto", invested_cents: 50, value_cents: 0 },
    ]);
    expect(summary).toEqual({
      investedCents: 750,
      valueCents: 1000,
      kinds: [
        { kind: "etf", valueCents: 900, percent: 90 },
        { kind: "stock", valueCents: 100, percent: 10 },
      ],
    });
  });

  it("copes with an empty and a worthless depot", () => {
    expect(summarize([]).kinds).toEqual([]);
    expect(summarize([{ kind: "bond", invested_cents: 5, value_cents: 0 }]).kinds).toEqual([]);
  });
});
