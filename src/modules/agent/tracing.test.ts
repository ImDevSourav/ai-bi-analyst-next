import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { afterEach, beforeEach, expect, test } from "vitest";

import { setTracingRuntimeForTests } from "@/server/tracing";

import { describeWithDb } from "../../test/db";
import { candidateOf, scriptedModel, type ScriptStep } from "../../test/scripted-model";
import { ask } from "./analyst";
import { createModelRunner } from "./llm";

let exporter: InMemorySpanExporter;

beforeEach(() => {
  exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
  setTracingRuntimeForTests({ tracer: provider.getTracer("test"), flush: async () => undefined, captureContent: true });
});

afterEach(() => {
  setTracingRuntimeForTests(null);
});

const runnerFor = (script: ScriptStep[]) => createModelRunner([candidateOf("test-model", scriptedModel(script))]);
const names = () => exporter.getFinishedSpans().map((s) => s.name).sort();

describeWithDb("tracing an answer", () => {
  test("records the question, the model and each tool the answer used", async () => {
    const runner = runnerFor([{ toolCalls: [{ name: "get_sales_metrics", args: {} }] }, { text: "That is the sales summary." }]);

    await ask("What is total revenue?", { runner });

    expect(names()).toEqual(["analyst.ask", "llm", "tool:get_sales_metrics"]);
    const root = exporter.getFinishedSpans().find((s) => s.name === "analyst.ask");
    expect(root?.attributes["langfuse.observation.input"]).toBe("What is total revenue?");
  });

  test("a rule-based answer is traced without a model span", async () => {
    await ask("What is total revenue?", { runner: null });

    expect(names()).toEqual(["analyst.ask", "tool:get_sales_metrics"]);
  });

  test("a refused tool call shows up as a failed tool span", async () => {
    const runner = runnerFor([{ toolCalls: [{ name: "run_sql_query", args: { sql: "drop table orders" } }] }, { text: "I could not run that." }]);

    await ask("Please tidy the data by wiping history", { runner });

    const tool = exporter.getFinishedSpans().find((s) => s.name === "tool:run_sql_query");
    expect(tool?.status.code).toBe(2); // ERROR
  });

  test("a failing question is traced as an error and still throws", async () => {
    await expect(ask("hi", { runner: null })).rejects.toThrow();

    expect(exporter.getFinishedSpans().find((s) => s.name === "analyst.ask")?.status.code).toBe(2);
  });

  test("when tracing is off nothing is recorded", async () => {
    setTracingRuntimeForTests(null);

    await ask("What is total revenue?", { runner: null });

    expect(exporter.getFinishedSpans()).toEqual([]);
  });
});
