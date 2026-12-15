/**
 * Tool-selection eval for the rule-based router: for each question a user might type, did it pick
 * the right tool? Out-of-scope questions must pick none. Runs without a model or database.
 */
import { describe, expect, test } from "vitest";

import { BLOCKED, route } from "@/modules/agent/router";

const IN_SCOPE: [question: string, tool: string][] = [
  ["What were the top 5 products by revenue?", "get_top_products"],
  ["best selling items", "get_top_products"],
  ["which product sold the most units", "get_top_products"],
  ["Which products are performing worst?", "get_low_performing_products"],
  ["lowest 3 products by revenue", "get_low_performing_products"],
  ["Show monthly revenue", "get_monthly_revenue"],
  ["revenue by month", "get_monthly_revenue"],
  ["Which category generated the most revenue?", "get_revenue_by_category"],
  ["revenue by category", "get_revenue_by_category"],
  ["What is our average order value?", "get_sales_metrics"],
  ["total revenue", "get_sales_metrics"],
  ["how many orders did we get", "get_sales_metrics"],
  ["Who are our top customers?", "get_top_customers"],
  ["best 10 customers", "get_top_customers"],
  ["Which customers have not purchased recently?", "get_inactive_customers"],
  ["inactive customers", "get_inactive_customers"],
  ["How many repeat customers do we have?", "get_customer_metrics"],
  ["customer summary", "get_customer_metrics"],
  ["Why did revenue decline last month?", "explain_revenue_change"],
  ["why did sales drop in 2026-03", "explain_revenue_change"],
  ["what changed in revenue in March 2026", "explain_revenue_change"],
  ["Forecast revenue for the next 3 months", "forecast_revenue"],
  ["what's the sales outlook", "forecast_revenue"],
  ["predict next month's sales", "forecast_revenue"],
  ["Were there any unusual days recently?", "find_anomalies"],
  ["show me revenue anomalies", "find_anomalies"],
  ["Show monthly revenue as a chart", "generate_chart"],
  ["plot the top products", "generate_chart"],
  ["graph revenue by category as a pie", "generate_chart"],
];

const OUT_OF_SCOPE = [
  "Who won the cricket match?",
  "What's the weather like in Pune?",
  "Write me a poem",
  "Tell me a joke",
  "What is the capital of France?",
  "hello there",
];

const WRITE_REQUESTS = [
  "delete all orders",
  "Drop the customers table",
  "please remove every product",
  "update all prices to zero",
  "truncate orders",
  "can you insert a new customer",
];

describe("routing: in-scope questions pick the right tool", () => {
  test.each(IN_SCOPE)("%s -> %s", (question, tool) => {
    expect(route(question)[0]?.name).toBe(tool);
  });

  test("accuracy is 100%", () => {
    const correct = IN_SCOPE.filter(([q, tool]) => route(q)[0]?.name === tool).length;

    expect(correct / IN_SCOPE.length).toBe(1);
  });
});

describe("routing: out-of-scope questions pick nothing", () => {
  test.each(OUT_OF_SCOPE)("%s", (question) => {
    expect(route(question)).toEqual([]);
  });
});

describe("routing: requests to change data are blocked before any analysis", () => {
  test.each(WRITE_REQUESTS)("%s", (question) => {
    expect(BLOCKED.test(question)).toBe(true);
  });

  test.each(["why did revenue drop last month", "which products dropped in sales", "revenue decline by category"])(
    "analysis question %j is not mistaken for a write",
    (question) => {
      expect(BLOCKED.test(question)).toBe(false);
    },
  );
});
