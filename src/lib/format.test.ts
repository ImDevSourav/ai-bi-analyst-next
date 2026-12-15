import { describe, expect, test } from "vitest";

import { formatCompact, formatMoney, formatMonth, formatSignedPct } from "./format";

describe("format", () => {
  test("formatMoney always shows two decimals with separators", () => {
    expect(formatMoney(1234.5)).toBe("1,234.50");
  });

  test.each([
    [1_953_234, "1.95M"],
    [12_400, "12.40K"],
    [950, "950.00"],
    [-24_595.68, "-24.60K"],
  ])("formatCompact(%d) -> %s", (input, expected) => {
    expect(formatCompact(input)).toBe(expected);
  });

  test.each([
    [12.34, "+12.3%"],
    [-4, "-4.0%"],
    [0, "0.0%"],
    [null, "n/a"],
  ])("formatSignedPct(%j) -> %s", (input, expected) => {
    expect(formatSignedPct(input)).toBe(expected);
  });

  test("formatMonth writes the month out", () => {
    expect(formatMonth("2026-10")).toBe("October 2026");
    expect(formatMonth("2026-01")).toBe("January 2026");
  });
});
