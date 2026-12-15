import { expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import golden from "./__fixtures__/golden.json";
import { AnalyticsInputError } from "./common";
import { revenueWaterfall } from "./waterfall";

describeWithDb("revenueWaterfall", () => {
  test("bridges last month's revenue to this month's, matching the explanation", async () => {
    const { steps, month, previousMonth } = await revenueWaterfall();
    const first = steps[0];
    const last = steps.at(-1)!;

    expect(month).toBe(golden.revenue_change_latest.month);
    expect(previousMonth).toBe(golden.revenue_change_latest.previous_month);
    expect(first).toMatchObject({ kind: "total" });
    expect(first.value).toBeCloseTo(golden.revenue_change_latest.previous_revenue, 1);
    expect(last.value).toBeCloseTo(golden.revenue_change_latest.revenue, 1);
  });

  test("the steps always add up exactly", async () => {
    for (const month of [undefined, "2026-03", "2025-12"]) {
      const { steps } = await revenueWaterfall(month);
      const changes = steps.filter((s) => s.kind === "change").reduce((sum, s) => sum + s.value, 0);

      expect(steps[0].value + changes).toBeCloseTo(steps.at(-1)!.value, 2);
    }
  });

  test("the biggest mover is listed first", async () => {
    const { steps } = await revenueWaterfall();
    const changes = steps.filter((s) => s.kind === "change").map((s) => Math.abs(s.value));
    const named = changes.slice(0, -1); // the last step may be the grouped remainder

    expect(steps[1].label).toBe("Electronics");
    expect(named).toEqual([...named].sort((a, b) => b - a));
  });

  test("rejects a month with no sales", async () => {
    await expect(revenueWaterfall("2020-01")).rejects.toThrow(AnalyticsInputError);
  });
});
