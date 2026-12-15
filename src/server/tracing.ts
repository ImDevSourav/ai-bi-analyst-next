/**
 * Optional tracing of every analyst answer to Langfuse, over OpenTelemetry (OTLP/HTTP). Off unless
 * LANGFUSE_SECRET_KEY and LANGFUSE_PROJECT_ID are set. A trace is one root span for the question,
 * one child per tool call, and one for the model when it answered.
 *
 * Privacy: the workspace is identified only by a hash, and tool *results* are never sent (only
 * arguments and timing). Set LANGFUSE_CAPTURE_CONTENT=false to leave out the question and answer too.
 * Tracing can never break an answer: every failure here is caught and logged.
 */
import { createHash } from "node:crypto";

import { SpanStatusCode, context, trace, type Tracer } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { after } from "next/server";

import { getEnv, type Env } from "./env";

const TRACER_NAME = "ai-bi-analyst";
const MAX_TEXT_LENGTH = 4000;
const USER_ID_LENGTH = 16;
const EXPORT_TIMEOUT_MS = 5000;

export interface ToolTiming {
  readonly name: string;
  readonly args: unknown;
  readonly startMs: number;
  readonly endMs: number;
  readonly ok: boolean;
}

export interface AskTrace {
  readonly workspaceId?: string;
  readonly question: string;
  readonly answer: string;
  readonly mode: string;
  readonly model: string | null;
  readonly supported: boolean;
  readonly notes: readonly string[];
  readonly startMs: number;
  readonly endMs: number;
  readonly tools: readonly ToolTiming[];
  readonly error?: string;
}

const clip = (text: string): string => (text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text);
const anonymise = (workspaceId: string): string => createHash("sha256").update(workspaceId).digest("hex").slice(0, USER_ID_LENGTH);

/** Writes the spans for one answer. Pure with respect to I/O: the tracer decides where they go. */
export function emitAskSpans(tracer: Tracer, data: AskTrace, captureContent: boolean): void {
  const root = tracer.startSpan("analyst.ask", {
    startTime: data.startMs,
    attributes: {
      "langfuse.trace.name": "analyst.ask",
      "langfuse.observation.type": "agent",
      ...(data.workspaceId ? { "langfuse.user.id": anonymise(data.workspaceId) } : {}),
      "langfuse.trace.tags": [`mode:${data.mode}`, data.supported ? "supported" : "unsupported"],
      "langfuse.observation.metadata.mode": data.mode,
      "langfuse.observation.metadata.notes": data.notes.join(" | "),
      ...(captureContent
        ? {
            "langfuse.trace.input": clip(data.question),
            "langfuse.observation.input": clip(data.question),
            "langfuse.trace.output": clip(data.answer),
            "langfuse.observation.output": clip(data.answer),
          }
        : {}),
    },
  });
  const parent = trace.setSpan(context.active(), root);

  if (data.model) {
    const generation = tracer.startSpan(
      "llm",
      {
        startTime: data.startMs,
        attributes: { "langfuse.observation.type": "generation", "gen_ai.response.model": data.model, "gen_ai.request.model": data.model },
      },
      parent,
    );
    generation.end(data.endMs);
  }
  for (const tool of data.tools) {
    const span = tracer.startSpan(
      `tool:${tool.name}`,
      { startTime: tool.startMs, attributes: { "langfuse.observation.type": "tool", "langfuse.observation.input": clip(JSON.stringify(tool.args ?? {})) } },
      parent,
    );
    if (!tool.ok) span.setStatus({ code: SpanStatusCode.ERROR });
    span.end(tool.endMs);
  }

  if (data.error) {
    root.setStatus({ code: SpanStatusCode.ERROR, message: data.error });
    root.setAttribute("langfuse.observation.level", "ERROR");
  }
  root.end(data.endMs);
}

export interface TracingConfig {
  readonly endpoint: string;
  readonly headers: Record<string, string>;
  readonly captureContent: boolean;
}

/** Null when tracing is not configured. */
export function tracingConfig(env: Pick<Env, "LANGFUSE_SECRET_KEY" | "LANGFUSE_PROJECT_ID" | "LANGFUSE_BASE_URL" | "LANGFUSE_CAPTURE_CONTENT">): TracingConfig | null {
  if (!env.LANGFUSE_SECRET_KEY || !env.LANGFUSE_PROJECT_ID) return null;
  return {
    endpoint: `${env.LANGFUSE_BASE_URL.replace(/\/+$/, "")}/api/public/otel/v1/traces`,
    headers: {
      authorization: `Bearer ${env.LANGFUSE_SECRET_KEY}`,
      "langfuse-project-id": env.LANGFUSE_PROJECT_ID,
      "x-langfuse-ingestion-version": "4",
    },
    captureContent: env.LANGFUSE_CAPTURE_CONTENT === "true",
  };
}

export interface Runtime {
  readonly tracer: Tracer;
  readonly flush: () => Promise<void>;
  readonly captureContent: boolean;
}

let runtime: Runtime | null | undefined;

function getRuntime(): Runtime | null {
  if (runtime !== undefined) return runtime;
  let env: Env;
  try {
    env = getEnv();
  } catch {
    return null; // an unusable environment is reported where it is needed, not by tracing
  }
  const config = tracingConfig(env);
  if (!config) return (runtime = null);
  const exporter = new OTLPTraceExporter({ url: config.endpoint, headers: config.headers, timeoutMillis: EXPORT_TIMEOUT_MS });
  const provider = new TracerProvider({ spanProcessors: [new BatchSpanProcessor({ exporter })] });
  return (runtime = { tracer: provider.getTracer(TRACER_NAME), flush: () => provider.forceFlush(), captureContent: config.captureContent });
}

/** Tests only: replace the exporter (or switch tracing off with null). Pass undefined to re-read the environment. */
export function setTracingRuntimeForTests(replacement: Runtime | null | undefined): void {
  runtime = replacement;
}

export const isTracingEnabled = (): boolean => getRuntime() !== null;

const logFailure = (error: unknown) => console.warn("tracing failed:", error instanceof Error ? error.message : error);

/** Fire and forget. Safe to call on every answer. */
export function recordAskTrace(data: AskTrace): void {
  try {
    const active = getRuntime();
    if (!active) return;
    emitAskSpans(active.tracer, data, active.captureContent);
    const flush = () => active.flush().catch(logFailure);
    try {
      after(flush); // keeps a serverless function alive until the spans are sent
    } catch {
      void flush(); // outside a request (scripts, tests)
    }
  } catch (error) {
    logFailure(error);
  }
}
