import { describe, expect, test } from "vitest";

import { describeWithDb } from "../../test/db";
import { TOOLS, ToolError, runTool, toAiTools } from "./tools";

describe("tool registry (no database)", () => {
  test.each([
    ["get_top_products", { limit: 0 }],
    ["get_top_products", { limit: 500 }],
    ["explain_revenue_change", { month: "October" }],
    ["generate_chart", { metric: "not_a_metric" }],
    ["get_inactive_customers", { days: 3 }],
  ])("%s rejects invalid arguments %j", async (name, args) => {
    await expect(runTool(name, args)).rejects.toThrow(ToolError);
  });

  test("rejects unknown tools", async () => {
    await expect(runTool("drop_tables", {})).rejects.toThrow(/unknown tool/);
  });

  test("exposes every tool to the AI SDK with a description", () => {
    const aiTools = toAiTools({ onResult: () => undefined });

    expect(Object.keys(aiTools).sort()).toEqual(TOOLS.map((t) => t.name).sort());
    expect(TOOLS.every((t) => t.description.length > 20)).toBe(true);
  });
});

describeWithDb("tool registry (database)", () => {
  test("records the defaults it applied", async () => {
    const result = await runTool("get_top_products", { limit: 1 });

    expect(result.args).toEqual({ limit: 1, by: "revenue" });
  });

  test("chart tool builds a chart from real data", async () => {
    const { data } = await runTool("generate_chart", { metric: "revenue_by_category", chart_type: "pie" });
    const chart = data as { chartType: string; points: unknown[]; data: unknown[] };

    expect(chart.chartType).toBe("pie");
    expect(chart.points.length).toBeGreaterThan(0);
    expect(chart.data.length).toBe(chart.points.length);
  });

  test("turns analytics input errors into tool errors the model can read", async () => {
    await expect(runTool("explain_revenue_change", { month: "2000-01" })).rejects.toThrow(
      /no data before/,
    );
  });

  test("reports every successful result to the hook, and nothing for failures", async () => {
    const seen: string[] = [];
    const aiTools = toAiTools({ onResult: (r) => seen.push(r.name) });
    const run = aiTools.get_sales_metrics.execute as (input: unknown, options: unknown) => Promise<unknown>;

    await run({}, { toolCallId: "t", messages: [] });

    expect(seen).toEqual(["get_sales_metrics"]);
  });

  test("run_sql_query returns rows and records only the query", async () => {
    const result = await runTool("run_sql_query", { sql: "select count(*) as n from orders" });

    expect(result.args).toEqual({ sql: "select count(*) as n from orders" });
    expect(result.data).toMatchObject({ columns: ["n"], rowCount: 1, truncated: false });
  });

  test("run_sql_query turns a refusal into a tool error the model can read", async () => {
    await expect(runTool("run_sql_query", { sql: "drop table orders" })).rejects.toThrow(ToolError);
  });
});
