import { getDb } from "@/server/db/client";

import type { Database, DateRange } from "./common";
import { topCustomers } from "./customers";
import { topProducts } from "./products";
import { monthlyRevenue, revenueByCategory } from "./sales";

export const CHART_METRICS = [
  "monthly_revenue",
  "monthly_orders",
  "average_order_value",
  "active_customers",
  "revenue_by_category",
  "top_products",
  "top_customers",
] as const;
export type ChartMetric = (typeof CHART_METRICS)[number];

export const CHART_TYPES = ["line", "bar", "pie"] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface ChartPoint {
  label: string;
  value: number;
}

/** Plain data, no rendering library: the UI decides how to draw it. */
export interface ChartSpec {
  metric: ChartMetric;
  chartType: ChartType;
  title: string;
  yLabel: string;
  points: ChartPoint[];
  data: unknown[];
}

const DEFAULT_TYPE: Record<ChartMetric, ChartType> = {
  monthly_revenue: "line",
  monthly_orders: "line",
  average_order_value: "line",
  active_customers: "line",
  revenue_by_category: "bar",
  top_products: "bar",
  top_customers: "bar",
};

type Series = Pick<ChartSpec, "title" | "yLabel" | "points" | "data">;

const monthlySeries = (
  rows: Awaited<ReturnType<typeof monthlyRevenue>>,
  title: string,
  yLabel: string,
  pick: (row: (typeof rows)[number]) => number,
): Series => ({
  title,
  yLabel,
  points: rows.map((r) => ({ label: r.month, value: pick(r) })),
  data: rows,
});

async function seriesFor(
  metric: ChartMetric,
  limit: number,
  db: Database,
  range: DateRange,
): Promise<Series> {
  switch (metric) {
    case "monthly_revenue":
      return monthlySeries(await monthlyRevenue(range, db), "Monthly revenue", "revenue", (r) => r.revenue);
    case "monthly_orders":
      return monthlySeries(await monthlyRevenue(range, db), "Monthly orders", "orders", (r) => r.orders);
    case "average_order_value":
      return monthlySeries(
        await monthlyRevenue(range, db),
        "Average order value by month",
        "average order value",
        (r) => r.averageOrderValue,
      );
    case "active_customers":
      return monthlySeries(
        await monthlyRevenue(range, db),
        "Active customers by month",
        "active customers",
        (r) => r.activeCustomers,
      );
    case "revenue_by_category": {
      const rows = await revenueByCategory(range, db);
      return {
        title: "Revenue by category",
        yLabel: "revenue",
        points: rows.map((r) => ({ label: r.category, value: r.revenue })),
        data: rows,
      };
    }
    case "top_products": {
      const rows = await topProducts(limit, "revenue", range, db);
      return {
        title: `Top ${limit} products by revenue`,
        yLabel: "revenue",
        points: rows.map((r) => ({ label: r.name, value: r.revenue })),
        data: rows,
      };
    }
    case "top_customers": {
      const rows = await topCustomers(limit, db);
      return {
        title: `Top ${limit} customers by revenue`,
        yLabel: "revenue",
        points: rows.map((r) => ({ label: r.name, value: r.lifetimeRevenue })),
        data: rows,
      };
    }
  }
}

export async function buildChart(
  metric: ChartMetric,
  chartType?: ChartType,
  limit = 5,
  db: Database = getDb(),
  range: DateRange = {},
): Promise<ChartSpec> {
  const series = await seriesFor(metric, limit, db, range);
  return { metric, chartType: chartType ?? DEFAULT_TYPE[metric], ...series };
}
