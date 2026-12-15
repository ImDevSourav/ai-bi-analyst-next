/**
 * Integration tests: every analytics function must reproduce the numbers the
 * original Python implementation produced from the same CSV data.
 * Runs against Postgres (DATABASE_URL); the database is seeded in global setup.
 */
import { afterAll, describe, expect, test } from "vitest";

import { camelize, expectClose } from "../../test/parity";
import { closeDb } from "@/server/db/client";
import golden from "./__fixtures__/golden.json";
import {
  customerSummary,
  explainRevenueChange,
  inactiveCustomers,
  latestCompleteMonth,
  lowPerformingProducts,
  monthlyRevenue,
  revenueByCategory,
  salesSummary,
  topCustomers,
  topProducts,
} from "./index";

const Q1_2026 = { start: "2026-01-01", end: "2026-03-31" };
const expected = camelize(golden) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Python names the mover label `category` / `product`; TypeScript uses one `label` field. */
const relabel = (rows: Record<string, unknown>[], key: string) =>
  rows.map(({ [key]: label, ...rest }) => ({ label, ...rest }));

/** Free-text driver details format floats differently in Python, so only compare the numbers. */
const withoutDetails = (explanation: Record<string, any>) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  ...explanation,
  drivers: explanation.drivers.map(({ factor, impact }: { factor: string; impact: number }) => ({ factor, impact })),
});

const normalizeExplanation = (e: Record<string, any>) => // eslint-disable-line @typescript-eslint/no-explicit-any
  withoutDetails({
    ...e,
    categoryChanges: relabel(e.categoryChanges, "category"),
    biggestProductDeclines: relabel(e.biggestProductDeclines, "product"),
  });

describe.skipIf(!process.env.DATABASE_URL)("analytics parity with the Python implementation", () => {
  afterAll(async () => {
    await closeDb();
  });

  test("sales summary, all time and for Q1 2026", async () => {
    expectClose(await salesSummary(), expected.salesSummary);
    expectClose(await salesSummary(Q1_2026), expected.salesSummaryQ12026);
  });

  test("monthly revenue, all time and for Q1 2026", async () => {
    expectClose(await monthlyRevenue(), expected.monthlyRevenue);
    expectClose(await monthlyRevenue(Q1_2026), expected.monthlyRevenueQ12026);
  });

  test("revenue by category", async () => {
    expectClose(await revenueByCategory(), expected.revenueByCategory);
  });

  test("top products by revenue and by units", async () => {
    expectClose(await topProducts(10, "revenue"), expected.topProductsRevenue);
    expectClose(await topProducts(10, "units"), expected.topProductsUnits);
  });

  test("low performing products, including zero-sales products", async () => {
    expectClose(await lowPerformingProducts(10), expected.lowPerformingProducts);
  });

  test("customer summary, inactive customers and top customers", async () => {
    expectClose(await customerSummary(90), expected.customerSummary);
    expectClose(await inactiveCustomers(90, 10), expected.inactiveCustomers);
    expectClose(await topCustomers(10), expected.topCustomers);
  });

  test("latest complete month", async () => {
    expect(await latestCompleteMonth()).toBe(expected.latestCompleteMonth);
  });

  test.each([
    ["the latest complete month", undefined, "revenueChangeLatest"],
    ["March 2026", "2026-03", "revenueChange202603"],
  ])("revenue change explanation for %s", async (_label, month, key) => {
    const actual = normalizeExplanation((await explainRevenueChange(month)) as unknown as Record<string, any>); // eslint-disable-line @typescript-eslint/no-explicit-any
    expectClose(actual, normalizeExplanation(expected[key]));
  });

  test("volume and AOV effects add up to the revenue change", async () => {
    const e = await explainRevenueChange();

    expect(Math.abs(e.volumeEffect + e.aovEffect - e.revenueChange)).toBeLessThanOrEqual(0.02);
  });

  test("rejects a month with no earlier data to compare against", async () => {
    await expect(explainRevenueChange("2000-01")).rejects.toThrow(/no data before/);
  });
});
