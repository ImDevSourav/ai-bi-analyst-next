import { describe, expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import { detectAnomalies, fillMissingDays, findRecentAnomalies, type DailyPoint } from "./anomalies";

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 0, 5); // a Monday

/** Weekdays ~1000, weekends ~400, with small repeatable wobble. */
function series(weeks: number, overrides: Record<number, number> = {}): DailyPoint[] {
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const date = new Date(START + i * DAY_MS);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    const wobble = ((i * 37) % 11) - 5; // -5..5
    return { date: date.toISOString().slice(0, 10), value: overrides[i] ?? (weekend ? 400 : 1000) + wobble * 4 };
  });
}

describe("detectAnomalies", () => {
  test("flags a spike and a drop against the same weekday's usual level", () => {
    const wednesdaySpike = 7 * 9 + 2;
    const fridayDrop = 7 * 10 + 4;
    const found = detectAnomalies(series(12, { [wednesdaySpike]: 3000, [fridayDrop]: 100 }));

    expect(found.map((a) => [a.date, a.direction])).toEqual([
      ["2026-03-11", "spike"],
      ["2026-03-20", "drop"],
    ]);
    expect(found[0].expected).toBeGreaterThan(900);
    expect(found[0].expected).toBeLessThan(1100);
  });

  test("does not treat quiet weekends as anomalies", () => {
    expect(detectAnomalies(series(12))).toEqual([]);
  });

  test("a series with no variation does not flag small changes", () => {
    const flat = Array.from({ length: 70 }, (_, i) => ({ date: new Date(START + i * DAY_MS).toISOString().slice(0, 10), value: 500 }));
    flat[65] = { ...flat[65], value: 505 };

    expect(detectAnomalies(flat)).toEqual([]);
  });

  test("a large change on a flat series is flagged", () => {
    const flat = Array.from({ length: 70 }, (_, i) => ({ date: new Date(START + i * DAY_MS).toISOString().slice(0, 10), value: 500 }));
    flat[65] = { ...flat[65], value: 900 };

    expect(detectAnomalies(flat).map((a) => a.date)).toEqual([flat[65].date]);
  });

  test("needs enough history of the same weekday", () => {
    expect(detectAnomalies(series(4, { 25: 5000 }))).toEqual([]);
  });

  test("a stricter threshold finds fewer anomalies", () => {
    const input = series(12, { 66: 1400 });

    expect(detectAnomalies(input, { threshold: 3.5 }).length).toBeGreaterThanOrEqual(detectAnomalies(input, { threshold: 50 }).length);
    expect(detectAnomalies(input, { threshold: 50 })).toEqual([]);
  });

  test("does not read future values: an early point is judged on its past only", () => {
    const input = series(12, { 70: 9000 });
    const early = detectAnomalies(input).filter((a) => a.date < "2026-03-01");

    expect(early).toEqual([]);
  });
});

describe("fillMissingDays", () => {
  test("adds zero-revenue days between the first and last", () => {
    const filled = fillMissingDays([{ date: "2026-01-01", value: 5 }, { date: "2026-01-04", value: 7 }]);

    expect(filled).toEqual([
      { date: "2026-01-01", value: 5 },
      { date: "2026-01-02", value: 0 },
      { date: "2026-01-03", value: 0 },
      { date: "2026-01-04", value: 7 },
    ]);
  });

  test("handles no data", () => {
    expect(fillMissingDays([])).toEqual([]);
  });
});

describeWithDb("findRecentAnomalies", () => {
  test("reports only days inside the recent window", async () => {
    const result = await findRecentAnomalies(14);

    expect(result.window.end >= result.window.start).toBe(true);
    expect(result.anomalies.every((a) => a.date >= result.window.start && a.date <= result.window.end)).toBe(true);
  });

  test("rejects a window that is too long", async () => {
    await expect(findRecentAnomalies(500)).rejects.toThrow(/days/);
  });
});
