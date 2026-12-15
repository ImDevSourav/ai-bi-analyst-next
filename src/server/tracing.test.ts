import { SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { describe, expect, test } from "vitest";

import { emitAskSpans, tracingConfig, type AskTrace } from "./tracing";

const BASE: AskTrace = {
  workspaceId: "00000000-0000-4000-8000-000000000001",
  question: "What were the top 5 products?",
  answer: "Widget led with 1,234.56.",
  mode: "llm",
  model: "test-model",
  supported: true,
  notes: [],
  startMs: 1_000,
  endMs: 3_000,
  tools: [{ name: "get_top_products", args: { limit: 5 }, startMs: 1_200, endMs: 1_800, ok: true }],
};

function spansFor(trace: AskTrace, captureContent = true) {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
  emitAskSpans(provider.getTracer("test"), trace, captureContent);
  return exporter.getFinishedSpans();
}

describe("emitAskSpans", () => {
  test("writes a root span with a child for the model and one per tool", () => {
    const spans = spansFor(BASE);

    expect(spans.map((s) => s.name).sort()).toEqual(["analyst.ask", "llm", "tool:get_top_products"]);
    const root = spans.find((s) => s.name === "analyst.ask");
    const tool = spans.find((s) => s.name === "tool:get_top_products");
    expect(tool?.parentSpanContext?.spanId).toBe(root?.spanContext().spanId);
    expect(tool?.attributes["langfuse.observation.type"]).toBe("tool");
    expect(tool?.attributes["langfuse.observation.input"]).toBe('{"limit":5}');
  });

  test("identifies the workspace by a hash, never its id", () => {
    const root = spansFor(BASE).find((s) => s.name === "analyst.ask");

    expect(String(root?.attributes["langfuse.user.id"])).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(root?.attributes)).not.toContain(BASE.workspaceId);
  });

  test("includes the question and answer by default", () => {
    const root = spansFor(BASE).find((s) => s.name === "analyst.ask");

    expect(root?.attributes["langfuse.observation.input"]).toBe(BASE.question);
    expect(root?.attributes["langfuse.observation.output"]).toBe(BASE.answer);
  });

  test("leaves out the question and answer when content capture is off", () => {
    const attributes = JSON.stringify(spansFor(BASE, false).map((s) => s.attributes));

    expect(attributes).not.toContain(BASE.question);
    expect(attributes).not.toContain("Widget led");
  });

  test("never sends tool results, only arguments", () => {
    const attributes = JSON.stringify(spansFor({ ...BASE, tools: [{ ...BASE.tools[0], args: { limit: 5 } }] }).map((s) => s.attributes));

    expect(attributes).not.toContain("revenue");
  });

  test("marks a failed tool call and a failed answer as errors", () => {
    const spans = spansFor({ ...BASE, error: "boom", tools: [{ ...BASE.tools[0], ok: false }] });

    expect(spans.find((s) => s.name === "tool:get_top_products")?.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans.find((s) => s.name === "analyst.ask")?.status).toMatchObject({ code: SpanStatusCode.ERROR, message: "boom" });
  });

  test("has no model span for a rule-based answer", () => {
    expect(spansFor({ ...BASE, model: null, mode: "fallback" }).map((s) => s.name)).not.toContain("llm");
  });

  test("clips very long text", () => {
    const root = spansFor({ ...BASE, answer: "x".repeat(50_000) }).find((s) => s.name === "analyst.ask");

    expect(String(root?.attributes["langfuse.observation.output"]).length).toBeLessThan(4100);
  });
});

describe("tracingConfig", () => {
  const ENV = { LANGFUSE_SECRET_KEY: "sk-lf-test", LANGFUSE_PROJECT_ID: "proj_1", LANGFUSE_BASE_URL: "https://cloud.langfuse.com/", LANGFUSE_CAPTURE_CONTENT: "true" as const };

  test("is off without both a secret key and a project id", () => {
    expect(tracingConfig({ ...ENV, LANGFUSE_SECRET_KEY: undefined })).toBeNull();
    expect(tracingConfig({ ...ENV, LANGFUSE_PROJECT_ID: undefined })).toBeNull();
  });

  test("builds the OTLP endpoint and auth headers", () => {
    expect(tracingConfig(ENV)).toEqual({
      endpoint: "https://cloud.langfuse.com/api/public/otel/v1/traces",
      headers: { authorization: "Bearer sk-lf-test", "langfuse-project-id": "proj_1", "x-langfuse-ingestion-version": "4" },
      captureContent: true,
    });
  });

  test("honours LANGFUSE_CAPTURE_CONTENT=false", () => {
    expect(tracingConfig({ ...ENV, LANGFUSE_CAPTURE_CONTENT: "false" })?.captureContent).toBe(false);
  });
});
