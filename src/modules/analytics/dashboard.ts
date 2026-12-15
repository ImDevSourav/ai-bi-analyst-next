import { getDb } from "@/server/db/client";

import { AnalyticsInputError, dataRange, type Database, type DateRange } from "./common";
import { buildChart, type ChartSpec } from "./charts";
import { customerSummary } from "./customers";
import { explainRevenueChange, type RevenueChangeExplanation } from "./diagnostics";
import { forecastRevenue, type RevenueForecast } from "./forecast";
import { buildInsights, type Insight } from "./insights";
import { topProducts, type ProductPerformance } from "./products";
import { salesSummary, type SalesSummary } from "./sales";
import { revenueWaterfall, type RevenueWaterfall } from "./waterfall";

export const DASHBOARD_TOP_PRODUCTS = 8;

export interface DashboardData {
  readonly range: DateRange;
  readonly dataRange: { start: string; end: string };
  readonly summary: SalesSummary;
  readonly totalCustomers: number;
  readonly monthlyChart: ChartSpec;
  readonly categoryChart: ChartSpec;
  readonly topProducts: ProductPerformance[];
  /** Latest-month story; always about the latest complete month, whatever the filter. */
  readonly change: RevenueChangeExplanation | null;
  readonly insights: Insight[];
  /** Null until there is enough history to project. */
  readonly forecast: RevenueForecast | null;
  readonly waterfall: RevenueWaterfall | null;
}

/** Optional panels: too little history is normal for a new workspace, not an error. */
async function orNull<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof AnalyticsInputError) return null;
    throw error;
  }
}

async function latestChange(db: Database): Promise<RevenueChangeExplanation | null> {
  try {
    return await explainRevenueChange(undefined, db);
  } catch (error) {
    if (error instanceof AnalyticsInputError) return null;
    throw error;
  }
}

export async function loadDashboard(range: DateRange = {}, db: Database = getDb()): Promise<DashboardData> {
  const [bounds, summary, customers, monthlyChart, categoryChart, products, change, insights, forecast, waterfall] = await Promise.all([
    dataRange(db),
    salesSummary(range, db),
    customerSummary(undefined, db),
    buildChart("monthly_revenue", undefined, 5, db, range),
    buildChart("revenue_by_category", undefined, 5, db, range),
    topProducts(DASHBOARD_TOP_PRODUCTS, "revenue", range, db),
    latestChange(db),
    buildInsights(db),
    orNull(forecastRevenue(3, db)),
    orNull(revenueWaterfall(undefined, db)),
  ]);
  return {
    range,
    dataRange: bounds,
    summary,
    totalCustomers: customers.totalCustomers,
    monthlyChart,
    categoryChart,
    topProducts: products,
    change,
    insights,
    forecast,
    waterfall,
  };
}
