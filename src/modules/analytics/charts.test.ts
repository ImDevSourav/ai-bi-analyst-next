import { expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import golden from "./__fixtures__/golden.json";
import { CHART_METRICS, buildChart } from "./charts";

const EXPECTED_DEFAULTS = {
  monthly_revenue: "line",
  monthly_orders: "line",
  average_order_value: "line",
  active_customers: "line",
  revenue_by_category: "bar",
  top_products: "bar",
  top_customers: "bar",
} as const;

describeWithDb("buildChart", () => {
  test.each(CHART_METRICS)("%s builds a chart with a sensible default type", async (metric) => {
    const chart = await buildChart(metric);

    expect(chart.chartType).toBe(EXPECTED_DEFAULTS[metric]);
    expect(chart.points.length).toBeGreaterThan(0);
    expect(chart.points).toHaveLength(chart.data.length);
    expect(chart.title.length).toBeGreaterThan(0);
  });

  test("an explicit chart type overrides the default", async () => {
    expect((await buildChart("revenue_by_category", "pie")).chartType).toBe("pie");
  });

  test("monthly revenue points match the analytics numbers", async () => {
    const chart = await buildChart("monthly_revenue");

    expect(chart.points.map((p) => p.label)).toEqual(golden.monthly_revenue.map((m) => m.month));
  });

  test("the limit shapes top-N charts", async () => {
    const chart = await buildChart("top_products", undefined, 3);

    expect(chart.points).toHaveLength(3);
    expect(chart.title).toBe("Top 3 products by revenue");
  });
});
