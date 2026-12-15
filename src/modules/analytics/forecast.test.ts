import { describe, expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import { AnalyticsInputError } from "./common";
import { addMonths } from "./diagnostics";
import { MIN_HISTORY_MONTHS, backtestMape, forecastRevenue, holtLinear } from "./forecast";

const linear = Array.from({ length: 12 }, (_, i) => 100 + 10 * i); // 100, 110 ... 210

describe("holtLinear", () => {
  test("continues a straight line", () => {
    const { forecast } = holtLinear(linear, 3);

    expect(forecast.map((f) => Math.round(f.value))).toEqual([220, 230, 240]);
  });

  test("a flat series stays flat", () => {
    const { forecast } = holtLinear(Array(10).fill(500), 2);

    expect(forecast[0].value).toBeCloseTo(500, 5);
    expect(forecast[1].value).toBeCloseTo(500, 5);
  });

  test("the interval is wider the further ahead it looks", () => {
    const noisy = [100, 120, 95, 130, 110, 140, 105, 150, 120, 160, 130, 170];

    const { forecast } = holtLinear(noisy, 4);
    const widths = forecast.map((f) => f.high - f.low);

    expect(widths[0]).toBeGreaterThan(0);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(forecast[0].low).toBeLessThan(forecast[0].value);
    expect(forecast[0].high).toBeGreaterThan(forecast[0].value);
  });

  test("a noisy upward series is forecast upward", () => {
    const noisy = [100, 108, 103, 115, 111, 122, 118, 130, 126, 137, 133, 145];

    const { forecast } = holtLinear(noisy, 1);

    expect(forecast[0].value).toBeGreaterThan(140);
    expect(forecast[0].value).toBeLessThan(160);
  });

  test(`needs at least ${MIN_HISTORY_MONTHS} months`, () => {
    expect(() => holtLinear([1, 2, 3], 2)).toThrow(AnalyticsInputError);
  });
});

describe("backtestMape", () => {
  test("is near zero on a perfectly linear series", () => {
    expect(backtestMape(linear)).toBeLessThan(0.001);
  });

  test("is null when there is too little history to hold months out", () => {
    expect(backtestMape([1, 2, 3, 4, 5, 6, 7])).toBeNull();
  });

  test("grows when the series turns around inside the held-out months", () => {
    const turn = [100, 110, 120, 130, 140, 150, 160, 170, 180, 150, 100, 50];

    expect(backtestMape(turn) ?? 0).toBeGreaterThan(0.1);
  });
});

describe("addMonths", () => {
  test.each([
    ["2026-10", 1, "2026-11"],
    ["2026-11", 2, "2027-01"],
    ["2026-01", -1, "2025-12"],
    ["2026-12", 13, "2028-01"],
  ])("%s + %d -> %s", (month, count, expected) => {
    expect(addMonths(month, count)).toBe(expected);
  });
});

describeWithDb("forecastRevenue", () => {
  test("projects the months after the latest complete one, within its interval", async () => {
    const result = await forecastRevenue(3);

    expect(result.forecast.map((f) => f.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
    for (const f of result.forecast) {
      expect(f.low).toBeLessThanOrEqual(f.value);
      expect(f.value).toBeLessThanOrEqual(f.high);
      expect(f.low).toBeGreaterThanOrEqual(0);
    }
    expect(result.history.at(-1)?.month).toBe("2026-10");
    expect(result.backtestErrorPct).not.toBeNull();
  });

  test.each([0, 7, 1.5])("rejects a horizon of %d months", async (horizon) => {
    await expect(forecastRevenue(horizon)).rejects.toThrow(AnalyticsInputError);
  });
});
