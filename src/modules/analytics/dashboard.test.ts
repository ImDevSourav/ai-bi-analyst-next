import { describe, expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import golden from "./__fixtures__/golden.json";
import { loadDashboard } from "./dashboard";
import { buildInsights } from "./insights";
import { parseRange } from "./range";

describe("parseRange", () => {
  test("accepts valid ISO dates", () => {
    expect(parseRange({ start: "2026-01-01", end: "2026-03-31" })).toEqual({ start: "2026-01-01", end: "2026-03-31" });
  });

  test.each([
    [{ start: "yesterday", end: "2026-03-31" }, { start: undefined, end: "2026-03-31" }],
    [{ start: "2026-02-30" }, { start: undefined, end: undefined }],
    [{ start: ["2026-01-01", "2026-02-01"] }, { start: "2026-01-01", end: undefined }],
    [{}, { start: undefined, end: undefined }],
  ])("ignores invalid input %j", (input, expected) => {
    expect(parseRange(input)).toEqual(expected);
  });

  test("drops a reversed range", () => {
    expect(parseRange({ start: "2026-05-01", end: "2026-01-01" })).toEqual({});
  });
});

describeWithDb("dashboard", () => {
  test("loads everything the page needs, matching the Python numbers", async () => {
    const data = await loadDashboard();

    expect(data.summary.revenue).toBeCloseTo(golden.sales_summary.revenue, 1);
    expect(data.monthlyChart.points).toHaveLength(golden.monthly_revenue.length);
    expect(data.topProducts).toHaveLength(8);
    expect(data.change?.month).toBe(golden.revenue_change_latest.month);
    expect(data.totalCustomers).toBe(golden.customer_summary.total_customers);
  });

  test("a date range narrows the numbers but not the latest-month story", async () => {
    const data = await loadDashboard({ start: "2026-01-01", end: "2026-03-31" });

    expect(data.summary.revenue).toBeCloseTo(golden.sales_summary_q1_2026.revenue, 1);
    expect(data.monthlyChart.points).toHaveLength(golden.monthly_revenue_q1_2026.length);
    expect(data.change?.month).toBe(golden.revenue_change_latest.month);
  });
});

describeWithDb("buildInsights", () => {
  test("produces one grounded sentence per fact", async () => {
    const insights = await buildInsights();

    expect(insights.map((i) => i.id)).toEqual(["revenue", "driver", "category", "product", "customers"]);
    expect(insights[0].text).toContain(golden.revenue_change_latest.month);
    expect(insights[2].text).toContain(golden.revenue_by_category[0].category);
  });
});
