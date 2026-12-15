import { describe, expect, test } from "vitest";

import { AnalyticsInputError, checkMonth, pctChange, round1, round2 } from "./common";
import { monthBounds, previousMonth } from "./diagnostics";

describe("number helpers", () => {
  test("round2 handles strings, nulls and negative zero", () => {
    expect(round2("12.345678")).toBe(12.35);
    expect(round2(null)).toBe(0);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
  });

  test("round1 rounds to one decimal", () => {
    expect(round1(12.34)).toBe(12.3);
  });

  test("pctChange returns null when the base is zero", () => {
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(110, 100)).toBe(10);
    expect(pctChange(75, 100)).toBe(-25);
  });
});

describe("month helpers", () => {
  test("checkMonth accepts YYYY-MM and rejects anything else", () => {
    expect(checkMonth("2026-03")).toBe("2026-03");
    expect(() => checkMonth("2026-13")).toThrow(AnalyticsInputError);
    expect(() => checkMonth("March")).toThrow(/YYYY-MM/);
  });

  test("monthBounds covers leap years and 30/31 day months", () => {
    expect(monthBounds("2024-02")).toEqual({ start: "2024-02-01", end: "2024-02-29" });
    expect(monthBounds("2025-02").end).toBe("2025-02-28");
    expect(monthBounds("2026-04").end).toBe("2026-04-30");
    expect(monthBounds("2026-12").end).toBe("2026-12-31");
  });

  test("previousMonth rolls back across a year boundary", () => {
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("2026-03")).toBe("2026-02");
  });
});
