/**
 * The analyst agent.
 *
 * ask() flow:
 * 1. validate the question, refuse anything that tries to modify data
 * 2. LLM mode: let the model pick tools (max MAX_STEPS rounds), run them, then
 *    verify every number in its answer with the guard
 * 3. no LLM, or the LLM fails: keyword router + templated answers
 *
 * The model never produces numbers on its own: they come from tools, and an
 * answer with a number that isn't in the data is replaced by a data-only one.
 */
import { generateText, stepCountIs, type ModelMessage } from "ai";

import { dataRange, hasData, latestCompleteMonth, type ChartSpec } from "@/modules/analytics";
import { currentWorkspaceId, getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";
import { isTracingEnabled, recordAskTrace, type ToolTiming } from "@/server/tracing";

import { NO_DATA_MESSAGE, UNSUPPORTED, renderAll } from "./answers";
import { ungroundedNumbers } from "./guard";
import { LlmError, getModelRunner, type ModelRunner } from "./llm";
import { systemPrompt } from "./prompts";
import { BLOCKED, route } from "./router";
import { ToolError, runTool, toAiTools, type ToolResult } from "./tools";

export const MAX_STEPS = 4;
export const MIN_QUESTION_LENGTH = 3;
export const MAX_QUESTION_LENGTH = 500;
const MAX_UNVERIFIED_SHOWN = 3;
const LLM_TEMPERATURE = 0.1;

export class QuestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuestionError";
  }
}

export interface HistoryMessage {
  readonly role: "user" | "assistant";
  readonly content: string;
}

export type AgentEvent =
  | { type: "tool-start"; name: string; args: unknown }
  | { type: "tool-result"; name: string }
  | { type: "fallback"; reason: string };

export interface AnalystResponse {
  question: string;
  answer: string;
  mode: "llm" | "fallback" | "rejected";
  supported: boolean;
  toolsUsed: { name: string; args: Record<string, unknown> }[];
  data: unknown;
  chart: ChartSpec | null;
  notes: string[];
  model: string | null;
}

export interface AskOptions {
  readonly history?: readonly HistoryMessage[];
  /** `null` forces rule-based mode; leave undefined to use the configured models. */
  readonly runner?: ModelRunner | null;
  readonly onEvent?: (event: AgentEvent) => void;
}

export function validateQuestion(question: string | undefined): string {
  const q = (question ?? "").trim();
  if (q.length < MIN_QUESTION_LENGTH) throw new QuestionError("question is too short");
  if (q.length > MAX_QUESTION_LENGTH) {
    throw new QuestionError(`question is too long (max ${MAX_QUESTION_LENGTH} characters)`);
  }
  return q;
}

function finish(
  question: string,
  answer: string,
  mode: AnalystResponse["mode"],
  results: readonly ToolResult[],
  notes: readonly string[],
  model: string | null = null,
): AnalystResponse {
  const chartResult = [...results].reverse().find((r) => r.name === "generate_chart");
  const chart = (chartResult?.data as ChartSpec | undefined) ?? null;
  const last = results.at(-1);
  const data = last ? (last.name === "generate_chart" ? chart?.data : last.data) : null;
  return {
    question,
    answer,
    mode,
    supported: results.length > 0,
    toolsUsed: results.map((r) => ({ name: r.name, args: r.args })),
    data: data ?? null,
    chart,
    notes: [...notes],
    model,
  };
}

async function buildSystemPrompt(): Promise<string> {
  const db = getDb();
  const [range, lastMonth] = await Promise.all([dataRange(db), latestCompleteMonth(db)]);
  return systemPrompt({ ...range, lastMonth });
}

interface LlmOutcome {
  readonly text: string;
  readonly results: ToolResult[];
  readonly modelId: string;
}

async function askLlm(
  question: string,
  history: readonly HistoryMessage[],
  runner: ModelRunner,
  onEvent: AskOptions["onEvent"],
): Promise<LlmOutcome> {
  const system = await buildSystemPrompt();
  const messages: ModelMessage[] = [...history, { role: "user", content: question }];
  const timeoutMs = getEnv().LLM_TIMEOUT_MS;

  const { value, modelId } = await runner.run(async (model) => {
    // A fresh list per attempt, so a failed model's partial results never leak into the next.
    const results: ToolResult[] = [];
    const tools = toAiTools({
      onStart: (name, args) => onEvent?.({ type: "tool-start", name, args }),
      onResult: (result) => {
        results.push(result);
        onEvent?.({ type: "tool-result", name: result.name });
      },
    });
    const response = await generateText({
      model,
      system,
      messages,
      tools,
      stopWhen: stepCountIs(MAX_STEPS),
      temperature: LLM_TEMPERATURE,
      maxRetries: 0, // fail over to the next model instead of retrying this one
      abortSignal: AbortSignal.timeout(timeoutMs),
    });
    return { text: response.text, results };
  });

  return { ...value, modelId };
}

async function askFallback(
  question: string,
  notes: readonly string[],
  onEvent: AskOptions["onEvent"],
): Promise<AnalystResponse> {
  const results: ToolResult[] = [];
  const errors: string[] = [];
  for (const planned of route(question)) {
    try {
      onEvent?.({ type: "tool-start", name: planned.name, args: planned.args });
      const result = await runTool(planned.name, planned.args);
      results.push(result);
      onEvent?.({ type: "tool-result", name: result.name });
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      errors.push(error.message);
    }
  }
  if (errors.length > 0 && results.length === 0) {
    return {
      ...finish(question, `I couldn't run that analysis: ${errors[0]}`, "fallback", [], notes),
      supported: false,
    };
  }
  return finish(question, renderAll(results), "fallback", results, notes);
}

function groundingSources(results: readonly ToolResult[], history: readonly HistoryMessage[]): unknown[] {
  // Earlier assistant answers were already verified, so follow-ups may refer to their numbers.
  return [...results.map((r) => r.data), ...history.filter((m) => m.role === "assistant").map((m) => m.content)];
}

async function answerQuestion(question: string, options: AskOptions): Promise<AnalystResponse> {
  const q = validateQuestion(question);
  const { history = [], onEvent } = options;

  if (BLOCKED.test(q)) {
    return {
      ...finish(q, "I can only read and analyse the data. I can't change or delete anything.", "rejected", [], []),
      supported: false,
    };
  }

  if (!(await hasData(getDb()))) {
    return {
      ...finish(q, NO_DATA_MESSAGE, "fallback", [], []),
      supported: false,
    };
  }

  const runner = options.runner === undefined ? getModelRunner() : options.runner;
  if (runner === null) {
    return askFallback(q, ["LLM not configured, used rule-based analysis"], onEvent);
  }

  let outcome: LlmOutcome;
  try {
    outcome = await askLlm(q, history, runner, onEvent);
  } catch (error) {
    if (!(error instanceof LlmError)) throw error;
    console.warn("llm failed, falling back:", error.message);
    onEvent?.({ type: "fallback", reason: error.message });
    return askFallback(q, [`${error.message}. Used rule-based analysis instead.`], onEvent);
  }

  const { text, results, modelId } = outcome;
  const questionContext = [...history.filter((m) => m.role === "user").map((m) => m.content), q].join(" ");
  const sources = groundingSources(results, history);

  if (results.length === 0) {
    // The model decided it's out of scope. Never let it state numbers without data.
    const answer = !text || ungroundedNumbers(text, sources, questionContext).length > 0 ? UNSUPPORTED : text;
    return { ...finish(q, answer, "llm", [], [], modelId), supported: false };
  }

  const unverified = ungroundedNumbers(text, sources, questionContext);
  const notes: string[] = [];
  let answer = text;
  if (!answer || unverified.length > 0) {
    if (unverified.length > 0) {
      notes.push(
        `LLM summary had unverified numbers [${unverified.slice(0, MAX_UNVERIFIED_SHOWN).join(", ")}], replaced with a data-only answer`,
      );
    }
    answer = renderAll(results);
  }
  return finish(q, answer, "llm", results, notes, modelId);
}

/**
 * Answers a question. When tracing is configured, the answer's tools, timings and outcome are also
 * sent to Langfuse (see `server/tracing.ts`); otherwise this is exactly `answerQuestion`.
 */
export async function ask(question: string, options: AskOptions = {}): Promise<AnalystResponse> {
  if (!isTracingEnabled()) return answerQuestion(question, options);

  const startMs = Date.now();
  const pending: { name: string; args: unknown; startMs: number }[] = [];
  const tools: ToolTiming[] = [];
  const onEvent = (event: AgentEvent) => {
    if (event.type === "tool-start") pending.push({ name: event.name, args: event.args, startMs: Date.now() });
    if (event.type === "tool-result") {
      const index = pending.findIndex((p) => p.name === event.name);
      if (index >= 0) tools.push({ ...pending.splice(index, 1)[0], endMs: Date.now(), ok: true });
    }
    options.onEvent?.(event);
  };

  try {
    const response = await answerQuestion(question, { ...options, onEvent });
    const endMs = Date.now();
    const failed = pending.map((p) => ({ ...p, endMs, ok: false }));
    recordAskTrace({
      workspaceId: currentWorkspaceId(),
      question: response.question,
      answer: response.answer,
      mode: response.mode,
      model: response.model,
      supported: response.supported,
      notes: response.notes,
      startMs,
      endMs,
      tools: [...tools, ...failed],
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    recordAskTrace({
      workspaceId: currentWorkspaceId(),
      question,
      answer: "",
      mode: "error",
      model: null,
      supported: false,
      notes: [],
      startMs,
      endMs: Date.now(),
      tools,
      error: message,
    });
    throw error;
  }
}
