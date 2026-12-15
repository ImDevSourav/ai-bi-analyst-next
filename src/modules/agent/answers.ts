/**
 * Plain templated answers built straight from tool output.
 *
 * Used when there is no LLM, when the LLM fails, or when the LLM's summary
 * mentions a number we can't verify. Boring on purpose, but always correct.
 */
import type {
  CategoryRevenue,
  ChartSpec,
  CustomerSummary,
  CustomerValue,
  InactiveCustomers,
  QueryResult,
  RecentAnomalies,
  RevenueForecast,
  MonthlyRevenue,
  ProductPerformance,
  RevenueChangeExplanation,
  SalesSummary,
} from "@/modules/analytics";

import { formatCount, formatMoney } from "@/lib/format";

import type { ToolResult } from "./tools";

export const UNSUPPORTED =
  "I can only answer questions about this store's sales, customers and products. Try for example: " +
  '"What were the top 5 products by revenue?", "Show monthly revenue as a chart", ' +
  '"Which customers have not purchased recently?" or "Why did revenue decline last month?"';

export const NO_DATA_MESSAGE =
  "This workspace has no data yet. Load the sample data or upload your own from Settings, then ask again.";

const DRIVERS_SHOWN = 4;

export const money = formatMoney;
const count = formatCount;

function sales(d: SalesSummary): string {
  const base =
    `Total revenue is ${money(d.revenue)} from ${count(d.orders)} completed orders, ` +
    `an average order value of ${money(d.averageOrderValue)}. ${count(d.unitsSold)} units were sold.`;
  const { cancelled = 0, returned = 0 } = d.ordersByStatus;
  return cancelled || returned
    ? `${base} ${cancelled} orders were cancelled and ${returned} returned (not counted).`
    : base;
}

function monthly(rows: readonly MonthlyRevenue[]): string {
  if (rows.length === 0) return "No completed orders in that period.";
  const lines = rows.map((r) => `- ${r.month}: ${money(r.revenue)} (${r.orders} orders)`);
  const best = rows.reduce((a, b) => (b.revenue > a.revenue ? b : a));
  return `Monthly revenue:\n${lines.join("\n")}\n\nBest month was ${best.month} with ${money(best.revenue)}.`;
}

function categories(rows: readonly CategoryRevenue[]): string {
  if (rows.length === 0) return "No category sales in that period.";
  const [top] = rows;
  const lines = rows.map((r) => `- ${r.category}: ${money(r.revenue)} (${r.sharePct}%)`);
  return (
    `${top.category} generated the most revenue: ${money(top.revenue)}, ${top.sharePct}% of the total.\n\n` +
    lines.join("\n")
  );
}

function products(rows: readonly ProductPerformance[], title: string): string {
  if (rows.length === 0) return "No product sales found.";
  const lines = rows.map(
    (r, i) => `${i + 1}. ${r.name} (${r.category}): ${money(r.revenue)} revenue, ${count(r.unitsSold)} units`,
  );
  return `${title}:\n${lines.join("\n")}`;
}

function customerMetrics(d: CustomerSummary): string {
  return (
    `There are ${d.totalCustomers} customers. ${d.customersWithPurchases} have purchased, ` +
    `${d.repeatCustomers} are repeat customers (${d.repeatRatePct}% of buyers) and ` +
    `${d.oneTimeCustomers} bought once. ${d.neverPurchased} have never purchased. ` +
    `${d.newCustomersLatestMonth} customers made their first purchase in ${d.latestMonth}. ` +
    `${d.inactiveCustomers} customers are inactive (no purchase in the last ` +
    `${d.inactiveDaysThreshold} days, as of ${d.referenceDate}).`
  );
}

function inactive(d: InactiveCustomers): string {
  const header =
    `${d.inactiveCount} customers have not purchased in the last ${d.daysThreshold} days ` +
    `(as of ${d.referenceDate}). Most valuable ones first:`;
  const lines = d.customers.map(
    (c) =>
      `- ${c.name} (${c.city}): last order ${c.lastOrderDate ?? "never"}, lifetime revenue ${money(c.lifetimeRevenue)}`,
  );
  return [header, ...lines].join("\n");
}

function topCustomersText(rows: readonly CustomerValue[]): string {
  const lines = rows.map(
    (r, i) => `${i + 1}. ${r.name} (${r.city}): ${money(r.lifetimeRevenue)} across ${r.orders} orders`,
  );
  return `Top customers by lifetime revenue:\n${lines.join("\n")}`;
}

function revenueChange(d: RevenueChangeExplanation): string {
  const head =
    `Revenue ${d.direction} in ${d.month}: ${money(d.revenue)} vs ${money(d.previousRevenue)} ` +
    `in ${d.previousMonth} (${d.revenueChangePct}%, ${money(d.revenueChange)}).\n\nWhat drove it (largest first):`;
  const drivers = d.drivers
    .slice(0, DRIVERS_SHOWN)
    .map((x) => `- ${x.factor}: ${money(x.impact)} (${x.detail})`);
  const { current: c, previous: p } = d.customers;
  const customers =
    `Customer activity: ${c.activeCustomers} active customers vs ${p.activeCustomers}, ` +
    `${c.newCustomers} new vs ${p.newCustomers}. Cancellation/return rate ${c.cancelReturnRatePct}% ` +
    `vs ${p.cancelReturnRatePct}%.`;
  return [head, ...drivers, "", customers].join("\n");
}

function forecast(d: RevenueForecast): string {
  const lines = d.forecast.map((f) => `- ${f.month}: ${money(f.value)} (95% range ${money(f.low)} to ${money(f.high)})`);
  const accuracy =
    d.backtestErrorPct === null
      ? "There was too little history to test its accuracy."
      : `Forecasting the last 3 known months blind missed by ${d.backtestErrorPct}% on average.`;
  return `Projected revenue:\n${lines.join("\n")}\n\nBased on ${d.historyMonths} months of history. ${accuracy} ${d.note}`;
}

function anomalies(d: RecentAnomalies): string {
  const span = `${d.window.start} to ${d.window.end}`;
  if (d.anomalies.length === 0) return `No unusual days between ${span}. ${d.method}`;
  const lines = d.anomalies.map(
    (a) => `- ${a.date}: revenue ${money(a.value)} against about ${money(a.expected)} for that weekday (${a.direction})`,
  );
  return `Unusual days between ${span}:\n${lines.join("\n")}\n\n${d.method}`;
}

const PREVIEW_ROWS = 10;

function queryResult(d: QueryResult): string {
  if (d.rowCount === 0) return "The query returned no rows.";
  const lines = d.rows
    .slice(0, PREVIEW_ROWS)
    .map((row) => `- ${d.columns.map((c) => `${c}: ${String(row[c])}`).join(", ")}`);
  const more = d.rowCount > PREVIEW_ROWS || d.truncated ? "\nOnly the first rows are shown." : "";
  return `Query result (${d.rowCount} rows):\n${lines.join("\n")}${more}`;
}

function chart(d: ChartSpec): string {
  return `Here is the ${d.title.toLowerCase()} chart, built from ${d.data.length} data points.`;
}

export function render(result: ToolResult): string {
  const d = result.data;
  switch (result.name) {
    case "get_sales_metrics":
      return sales(d as SalesSummary);
    case "get_monthly_revenue":
      return monthly(d as MonthlyRevenue[]);
    case "get_revenue_by_category":
      return categories(d as CategoryRevenue[]);
    case "get_top_products": {
      const rows = d as ProductPerformance[];
      const by = result.args.by === "units" ? "units sold" : "revenue";
      return products(rows, `Top ${rows.length} products by ${by}`);
    }
    case "get_low_performing_products": {
      const rows = d as ProductPerformance[];
      return products(rows, `Lowest ${rows.length} products by revenue`);
    }
    case "get_customer_metrics":
      return customerMetrics(d as CustomerSummary);
    case "get_inactive_customers":
      return inactive(d as InactiveCustomers);
    case "get_top_customers":
      return topCustomersText(d as CustomerValue[]);
    case "explain_revenue_change":
      return revenueChange(d as RevenueChangeExplanation);
    case "forecast_revenue":
      return forecast(d as RevenueForecast);
    case "find_anomalies":
      return anomalies(d as RecentAnomalies);
    case "run_sql_query":
      return queryResult(d as QueryResult);
    case "generate_chart":
      return chart(d as ChartSpec);
    default:
      return JSON.stringify(d);
  }
}

export function renderAll(results: readonly ToolResult[]): string {
  return results.length > 0 ? results.map(render).join("\n\n") : UNSUPPORTED;
}
