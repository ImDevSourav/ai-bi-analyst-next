import { describe, expect, test } from "vitest";

import golden from "../analytics/__fixtures__/golden.json";
import { describeWithDb } from "../../test/db";
import { apiError, candidateOf, scriptedModel, type ScriptStep } from "../../test/scripted-model";
import { UNSUPPORTED, money } from "./answers";
import { MAX_STEPS, QuestionError, ask, type AgentEvent } from "./analyst";
import { createModelRunner } from "./llm";

const runnerFor = (script: ScriptStep[]) => {
  const model = scriptedModel(script);
  return { model, runner: createModelRunner([candidateOf("test-model", model)]) };
};

describe("question validation", () => {
  test.each(["", "  ", "hi", "x".repeat(501)])("rejects %j", async (q) => {
    await expect(ask(q, { runner: null })).rejects.toThrow(QuestionError);
  });

  test("refuses requests to change data without calling anything", async () => {
    const response = await ask("delete all orders from last month", { runner: null });

    expect(response).toMatchObject({ mode: "rejected", supported: false });
  });
});

describeWithDb("analyst with a scripted LLM", () => {
  const top = golden.top_products_revenue[0];

  test("keeps a grounded answer and feeds the tool result back to the model", async () => {
    const { model, runner } = runnerFor([
      { toolCalls: [{ name: "get_top_products", args: { limit: 1 } }] },
      { text: `The top product is ${top.name} with ${money(top.revenue)} in revenue.` },
    ]);

    const response = await ask("What is the top product?", { runner });

    expect(response).toMatchObject({ mode: "llm", supported: true, model: "test-model" });
    expect(response.answer).toContain(top.name);
    expect(response.toolsUsed).toEqual([{ name: "get_top_products", args: { limit: 1, by: "revenue" } }]);
    expect(model.doGenerateCalls[1].prompt.at(-1)?.role).toBe("tool");
  });

  test("answers a custom question through governed SQL and keeps the query visible", async () => {
    const query = "select count(*) as customers from customers";
    const { runner } = runnerFor([
      { toolCalls: [{ name: "run_sql_query", args: { sql: query } }] },
      { text: `There are ${golden.customer_summary.total_customers} customers.` },
    ]);

    const response = await ask("How many customers are in each city bucket?", { runner });

    expect(response).toMatchObject({ mode: "llm", supported: true });
    expect(response.toolsUsed).toEqual([{ name: "run_sql_query", args: { sql: query } }]);
    expect(response.answer).toContain(String(golden.customer_summary.total_customers));
  });

  test("tells the model why a query was refused and never shows its data", async () => {
    const { model, runner } = runnerFor([
      { toolCalls: [{ name: "run_sql_query", args: { sql: 'select email from "user"' } }] },
      { text: "I could not run that query, so I have no figures for it." },
    ]);

    const response = await ask("List every login email in the system", { runner });

    const toolTurn = JSON.stringify(model.doGenerateCalls[1].prompt.at(-1));
    expect(toolTurn).toContain('Table \\"user\\" is not available');
    expect(response.toolsUsed).toEqual([]);
  });

  test("replaces an answer containing a number that is not in the data", async () => {
    const { runner } = runnerFor([
      { toolCalls: [{ name: "get_sales_metrics", args: {} }] },
      { text: "Revenue was 9,999,999 this year." },
    ]);

    const response = await ask("total revenue?", { runner });

    expect(response.answer).not.toContain("9,999,999");
    expect(response.answer).toContain("Total revenue is");
    expect(response.notes.some((n) => n.includes("unverified"))).toBe(true);
  });

  test("falls back to rule-based analysis when the model is rate limited", async () => {
    const { runner } = runnerFor([apiError(429)]);

    const response = await ask("Which category generated the most revenue?", { runner });

    expect(response.mode).toBe("fallback");
    expect(response.toolsUsed[0].name).toBe("get_revenue_by_category");
    expect(response.notes[0]).toContain("quota");
  });

  test("moves to the next model when the first is overloaded", async () => {
    const down = scriptedModel([apiError(503)]);
    const up = scriptedModel([{ text: "Out of scope, sorry." }]);
    const runner = createModelRunner([candidateOf("main", down), candidateOf("backup", up)]);

    const response = await ask("anything about sales", { runner });

    expect(response.model).toBe("backup");
    expect(down.doGenerateCalls).toHaveLength(1);
  });

  test("a bad tool call gets the error back and the model recovers", async () => {
    const { model, runner } = runnerFor([
      { toolCalls: [{ name: "get_top_products", args: { limit: 500 }, id: "c1" }] },
      { toolCalls: [{ name: "get_top_products", args: { limit: 3 }, id: "c2" }] },
      { text: "Here are the top 3 products." },
    ]);

    const response = await ask("top products", { runner });

    expect(JSON.stringify(model.doGenerateCalls[1].prompt.at(-1))).toMatch(/error/i);
    expect(response.supported).toBe(true);
    expect(response.data).toHaveLength(3);
  });

  test("an out-of-scope answer without tools becomes the standard refusal", async () => {
    const { runner } = runnerFor([{ text: "Tomorrow will be 31 degrees and sunny." }]);

    const response = await ask("What's the weather tomorrow?", { runner });

    expect(response).toMatchObject({ supported: false, answer: UNSUPPORTED });
  });

  test("a chart request returns chart data", async () => {
    const { runner } = runnerFor([
      { toolCalls: [{ name: "generate_chart", args: { metric: "monthly_revenue" } }] },
      { text: "Here is monthly revenue as a line chart." },
    ]);

    const response = await ask("Show me monthly revenue as a chart", { runner });

    expect(response.chart?.chartType).toBe("line");
    expect(response.chart?.points).toHaveLength(golden.monthly_revenue.length);
  });

  test("running out of steps falls back to the templated answer", async () => {
    const { runner } = runnerFor(
      Array.from({ length: MAX_STEPS }, (_, i) => ({
        toolCalls: [{ name: "get_sales_metrics", args: {}, id: `c${i}` }],
      })),
    );

    const response = await ask("revenue?", { runner });

    expect(response.answer).toMatch(/^Total revenue is/);
  });

  test("earlier messages are sent to the model and their numbers may be referenced", async () => {
    const { model, runner } = runnerFor([{ text: "As I said, that was 123,456.78 in total." }]);
    const history = [
      { role: "user", content: "What was revenue in March?" },
      { role: "assistant", content: "March revenue was 123,456.78." },
    ] as const;

    const response = await ask("and was that a lot?", { runner, history });

    expect(response.answer).toContain("123,456.78");
    expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain("March revenue was");
  });

  test("reports tool progress as events", async () => {
    const { runner } = runnerFor([
      { toolCalls: [{ name: "get_sales_metrics", args: {} }] },
      { text: "Done." },
    ]);
    const events: AgentEvent[] = [];

    await ask("total revenue?", { runner, onEvent: (e) => events.push(e) });

    expect(events.map((e) => e.type)).toEqual(["tool-start", "tool-result"]);
  });
});

describeWithDb("analyst without an LLM", () => {
  test("an unsupported question gets the standard refusal", async () => {
    const response = await ask("Who won the cricket match?", { runner: null });

    expect(response).toMatchObject({ supported: false, answer: UNSUPPORTED, mode: "fallback" });
  });

  test("a tool error is reported instead of thrown", async () => {
    const response = await ask("why did revenue change in 2000-01", { runner: null });

    expect(response.supported).toBe(false);
    expect(response.answer).toContain("couldn't run that analysis");
  });
});
