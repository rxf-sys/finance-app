import { describe, expect, it } from "vitest";
import { durationText, formatIban, formatRateInput, parseRateInput } from "./accounts";

describe("formatIban", () => {
  it("groups in blocks of four", () => {
    expect(formatIban("DE89370400440532013000")).toBe("DE89 3704 0044 0532 0130 00");
  });

  it("is stable for already formatted input and short strings", () => {
    expect(formatIban("DE89 3704 0044 0532 0130 00")).toBe("DE89 3704 0044 0532 0130 00");
    expect(formatIban("DE89")).toBe("DE89");
  });
});

describe("loan inputs", () => {
  it("reads and writes percentages as basis points", () => {
    expect(parseRateInput("3,45 %")).toBe(345);
    expect(parseRateInput("0")).toBe(0);
    expect(formatRateInput(345)).toBe("3,45");
    expect(parseRateInput(formatRateInput(10_000))).toBe(10_000);
  });

  it("rejects what is no rate", () => {
    for (const text of ["", "-1", "100,01", "drei", "3,456"]) expect(parseRateInput(text)).toBeNull();
  });

  it("spells out the duration", () => {
    expect([1, 11, 12, 13, 27].map(durationText)).toEqual([
      "1 Monat",
      "11 Monate",
      "1 Jahr",
      "1 Jahr, 1 Monat",
      "2 Jahre, 3 Monate",
    ]);
  });
});
