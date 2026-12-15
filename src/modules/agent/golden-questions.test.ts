/**
 * Questions from the original brief, answered in rule-based mode (deterministic),
 * and checked against the numbers the Python implementation produced.
 */
import { expect, test } from "vitest";

import golden from "../analytics/__fixtures__/golden.json";
import { describeWithDb } from "../../test/db";
import { ask } from "./analyst";
import { money } from "./answers";

const answer = (question: string) => ask(question, { runner: null });

describeWithDb("golden questions (rule-based mode)", () => {
  test("top 5 products by revenue", async () => {
    const expected = golden.top_products_revenue.slice(0, 5);

    const r = await answer("What were the top 5 products by revenue?");

    expect((r.data as { name: string }[]).map((p) => p.name)).toEqual(expected.map((p) => p.name));
    for (const p of expected) {
      expect(r.answer).toContain(p.name);
      expect(r.answer).toContain(money(p.revenue));
    }
  });

  test("monthly revenue lists every month", async () => {
    const r = await answer("Show monthly revenue.");

    expect(r.data).toHaveLength(golden.monthly_revenue.length);
    for (const m of golden.monthly_revenue) expect(r.answer).toContain(`${m.month}: ${money(m.revenue)}`);
  });

  test("customers who have not purchased recently", async () => {
    const r = await answer("Which customers have not purchased recently?");

    expect(r.answer.startsWith(`${golden.inactive_customers.inactive_count} customers`)).toBe(true);
  });

  test("category with the most revenue", async () => {
    const top = golden.revenue_by_category[0];

    const r = await answer("Which category generated the most revenue?");

    expect(r.answer.startsWith(`${top.category} generated the most revenue: ${money(top.revenue)}`)).toBe(true);
  });

  test("average order value", async () => {
    const r = await answer("What is our average order value?");

    expect(r.answer).toContain(money(golden.sales_summary.average_order_value));
  });

  test("why revenue declined last month", async () => {
    const expected = golden.revenue_change_latest;

    const r = await answer("Why did revenue decline last month?");

    expect(r.data).toMatchObject({ direction: "declined", orders: expected.orders });
    expect(r.answer).toContain(money(expected.revenue));
    expect(r.answer).toContain(money(expected.previous_revenue));
    expect(r.answer).toContain("Electronics");
  });

  test("a chart request uses real data", async () => {
    const r = await answer("Show me monthly revenue as a chart");

    expect(r.chart?.points).toHaveLength(golden.monthly_revenue.length);
  });
});
