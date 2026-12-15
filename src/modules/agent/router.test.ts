import { describe, expect, test } from "vitest";

import { BLOCKED, route } from "./router";

describe("route", () => {
  test.each([
    ["What were the top 5 products by revenue?", "get_top_products", { limit: 5, by: "revenue" }],
    ["best selling products", "get_top_products", { limit: 5, by: "units" }],
    ["lowest 3 products", "get_low_performing_products", { limit: 3 }],
    ["Which customers have not purchased recently?", "get_inactive_customers", {}],
    ["customers inactive for 120 days", "get_inactive_customers", { days: 120 }],
    ["top 7 customers", "get_top_customers", { limit: 7 }],
    ["how many customers do we have", "get_customer_metrics", {}],
    ["Which category generated the most revenue?", "get_revenue_by_category", {}],
    ["show revenue per month", "get_monthly_revenue", {}],
    ["What is our average order value?", "get_sales_metrics", {}],
    ["Why did revenue decline last month?", "explain_revenue_change", {}],
    ["why did sales drop in March 2026", "explain_revenue_change", { month: "2026-03" }],
    ["why did revenue fall in 2026-05", "explain_revenue_change", { month: "2026-05" }],
  ])("%s -> %s", (question, tool, args) => {
    expect(route(question)).toEqual([{ name: tool, args }]);
  });

  test("chart requests pick the metric, type and a capped limit", () => {
    expect(route("Show monthly revenue as a chart")).toEqual([
      { name: "generate_chart", args: { metric: "monthly_revenue", limit: 5 } },
    ]);
    expect(route("pie chart of revenue by category")[0].args).toMatchObject({
      metric: "revenue_by_category",
      chart_type: "pie",
    });
    expect(route("bar chart of top 40 products")[0].args).toMatchObject({ metric: "top_products", limit: 20 });
  });

  test("returns nothing for unsupported questions", () => {
    expect(route("Who won the cricket match?")).toEqual([]);
  });
});

describe("BLOCKED", () => {
  test.each([
    "delete all orders from last month",
    "please DROP the table",
    "update prices",
    "remove that customer",
    "drop table orders",
    "truncate orders",
    "Delete everything",
    "can you remove inactive customers",
  ])("refuses %s", (q) => expect(BLOCKED.test(q)).toBe(true));

  test.each([
    "show revenue by month",
    "why did revenue drop last month?",
    "which customers dropped off",
    "why did the number of orders drop recently",
    "what was the latest order update",
  ])("does not refuse the analysis question %s", (q) => expect(BLOCKED.test(q)).toBe(false));
});

describe("route (forecasts)", () => {
  test.each([
    ["Forecast revenue for next month", {}],
    ["What is the revenue outlook?", {}],
    ["predict sales for the next 5 months", { months: 5 }],
    ["project revenue for the next 12 months", { months: 6 }],
  ])("%s", (question, args) => {
    expect(route(question)).toEqual([{ name: "forecast_revenue", args }]);
  });
});

describe("route (anomalies)", () => {
  test.each([
    ["Were there any unusual days recently?", {}],
    ["show me anomalies in the last 30 days", { days: 30 }],
    ["any revenue spikes in the past 3 days", { days: 7 }],
    ["any outliers in the last 500 days", { days: 90 }],
  ])("%s", (question, args) => {
    expect(route(question)).toEqual([{ name: "find_anomalies", args }]);
  });

  test("a plain revenue-drop question still goes to the explainer", () => {
    expect(route("why did revenue drop last month")[0].name).toBe("explain_revenue_change");
  });
});
