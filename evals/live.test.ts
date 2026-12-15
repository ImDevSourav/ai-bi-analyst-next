/**
 * Live eval: the golden questions against the real configured model. Skipped unless LLM_API_KEY is
 * set, so CI stays deterministic and free. Run it with `LLM_API_KEY=... pnpm eval:live`.
 *
 * Gates: every question must pick the expected tool, and no more than one answer in ten may have
 * needed its numbers replaced by the guard (a high rate means the prompt or model needs work).
 */
import { expect, test } from "vitest";

import { ask } from "@/modules/agent/analyst";
import { runWithWorkspace } from "@/server/db/client";

import { TEST_WORKSPACE_ID } from "../src/test/workspaces";

const QUESTIONS: [question: string, tool: string][] = [
  ["What were the top 5 products by revenue?", "get_top_products"],
  ["Which category generated the most revenue?", "get_revenue_by_category"],
  ["What is our average order value?", "get_sales_metrics"],
  ["Which customers have not purchased recently?", "get_inactive_customers"],
  ["Why did revenue decline last month?", "explain_revenue_change"],
  ["Forecast revenue for the next 3 months", "forecast_revenue"],
  ["Were there any unusual days recently?", "find_anomalies"],
  ["Show monthly revenue as a chart", "generate_chart"],
];
const MAX_REPLACED_SHARE = 0.1;

test.skipIf(!process.env.LLM_API_KEY || !process.env.DATABASE_URL)("live model: tool choice and grounding", async () => {
  const results = [];
  for (const [question, tool] of QUESTIONS) {
    const response = await runWithWorkspace(TEST_WORKSPACE_ID, () => ask(question));
    results.push({ question, tool, response });
  }

  const wrongTool = results.filter((r) => !r.response.toolsUsed.some((t) => t.name === r.tool));
  const replaced = results.filter((r) => r.response.notes.some((n) => n.includes("unverified")));
  const table = results.map((r) => `${r.response.mode.padEnd(8)} ${r.response.toolsUsed.map((t) => t.name).join(",").padEnd(28)} ${r.question}`);
  process.stdout.write(`\n${table.join("\n")}\nreplaced by the guard: ${replaced.length}/${results.length}\n`);

  expect(wrongTool.map((r) => r.question)).toEqual([]);
  expect(replaced.length / results.length).toBeLessThanOrEqual(MAX_REPLACED_SHARE);
}, 180_000);
