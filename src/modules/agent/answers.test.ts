import { expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import { UNSUPPORTED, render, renderAll } from "./answers";
import { runTool } from "./tools";

const CASES: [string, Record<string, unknown>, RegExp][] = [
  ["get_sales_metrics", {}, /^Total revenue is [\d,]+\.\d{2} from/],
  ["get_monthly_revenue", {}, /^Monthly revenue:\n- \d{4}-\d{2}: /],
  ["get_revenue_by_category", {}, /generated the most revenue/],
  ["get_top_products", { limit: 2, by: "units" }, /^Top 2 products by units sold:/],
  ["get_low_performing_products", { limit: 2 }, /^Lowest 2 products by revenue:/],
  ["get_customer_metrics", {}, /^There are \d+ customers/],
  ["get_inactive_customers", { limit: 2 }, /customers have not purchased in the last 90 days/],
  ["get_top_customers", { limit: 2 }, /^Top customers by lifetime revenue:/],
  ["explain_revenue_change", {}, /^Revenue (declined|increased|was flat) in \d{4}-\d{2}/],
  ["forecast_revenue", { months: 2 }, /^Projected revenue:\n- \d{4}-\d{2}: [\d,]+\.\d{2} \(95% range .* to .*\)\n- /],
  ["run_sql_query", { sql: "select status, count(*) as n from orders group by status order by status" }, /^Query result \(3 rows\):\n- status: cancelled, n: \d+/],
  ["find_anomalies", { days: 30 }, /^(Unusual days between|No unusual days between) \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}/],
  ["generate_chart", { metric: "top_products" }, /chart, built from 5 data points\.$/],
];

describeWithDb("answer templates", () => {
  test.each(CASES)("%s renders readable text", async (name, args, pattern) => {
    const text = render(await runTool(name, args));

    expect(text).toMatch(pattern);
    expect(text).not.toContain("[object Object]");
  });

  test("joins several results with blank lines", async () => {
    const results = [await runTool("get_sales_metrics", {}), await runTool("get_top_customers", { limit: 1 })];

    expect(renderAll(results).split("\n\n")).toHaveLength(2);
  });

  test("no results means the standard refusal", () => {
    expect(renderAll([])).toBe(UNSUPPORTED);
  });

  test("mentions cancelled and returned orders when there are any", async () => {
    expect(render(await runTool("get_sales_metrics", {}))).toMatch(/cancelled and \d+ returned/);
  });
});
