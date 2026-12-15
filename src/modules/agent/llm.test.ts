import { describe, expect, test } from "vitest";

import { apiError, candidateOf } from "../../test/scripted-model";
import {
  LlmError,
  buildModelCandidates,
  createModelRunner,
  isRetryableModelError,
  modelChainIds,
} from "./llm";
import { parseEnv } from "@/server/env";

const URL = "postgres://postgres:postgres@localhost:5434/bi_analyst";
const fakeModel = {} as never;

function runnerOver(ids: string[]) {
  return createModelRunner(ids.map((id) => candidateOf(id, fakeModel)));
}

/** An `attempt` that plays back outcomes in order and records which model it was asked to use. */
function playback(outcomes: (Error | string)[]) {
  const tried: string[] = [];
  const attempt = async (_model: unknown, id: string) => {
    tried.push(id);
    const outcome = outcomes.shift();
    if (outcome instanceof Error) throw outcome;
    return outcome;
  };
  return { tried, attempt };
}

describe("model fallback chain", () => {
  test("falls through to the next model on retryable errors", async () => {
    const runner = runnerOver(["main", "backup-1", "backup-2"]);
    const { tried, attempt } = playback([apiError(503), apiError(404), "ok"]);

    const result = await runner.run(attempt);

    expect(result).toEqual({ value: "ok", modelId: "backup-2" });
    expect(tried).toEqual(["main", "backup-1", "backup-2"]);
  });

  test("sticks with the model that worked last", async () => {
    const runner = runnerOver(["main", "backup-1"]);
    const { tried, attempt } = playback([apiError(503), "a", "b"]);

    await runner.run(attempt);
    await runner.run(attempt);

    expect(tried).toEqual(["main", "backup-1", "backup-1"]);
  });

  test("raises when every model is down", async () => {
    const runner = runnerOver(["a", "b", "c"]);
    const { attempt } = playback([apiError(503), apiError(503), apiError(503)]);

    await expect(runner.run(attempt)).rejects.toThrow(/all LLM models unavailable \(a, b, c\)/);
  });

  test("reports a rate limit when the last failure was a 429", async () => {
    const runner = runnerOver(["a", "b"]);
    const { attempt } = playback([apiError(503), apiError(429)]);

    await expect(runner.run(attempt)).rejects.toThrow(/rate limit/);
  });

  test("a bad request does not try other models", async () => {
    const runner = runnerOver(["main", "backup"]);
    const { tried, attempt } = playback([apiError(400)]);

    await expect(runner.run(attempt)).rejects.toThrow(LlmError);
    expect(tried).toEqual(["main"]);
  });

  test("bad credentials stop the chain with a clear message", async () => {
    const runner = runnerOver(["main", "backup"]);
    const { tried, attempt } = playback([apiError(401)]);

    await expect(runner.run(attempt)).rejects.toThrow(/authentication failed/);
    expect(tried).toEqual(["main"]);
  });

  test("a timeout moves on to the next model", async () => {
    const runner = runnerOver(["main", "backup"]);
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const { attempt } = playback([timeout, "ok"]);

    expect((await runner.run(attempt)).modelId).toBe("backup");
  });
});

describe("isRetryableModelError", () => {
  test.each([404, 429, 500, 502, 503, 504])("retries on %i", (status) => {
    expect(isRetryableModelError(apiError(status))).toBe(true);
  });

  test.each([400, 422])("does not retry on %i", (status) => {
    expect(isRetryableModelError(apiError(status))).toBe(false);
  });

  test("does not retry on unknown errors", () => {
    expect(isRetryableModelError(new Error("boom"))).toBe(false);
  });
});

describe("provider configuration", () => {
  test("no key means no models (rule-based mode)", () => {
    expect(buildModelCandidates(parseEnv({ DATABASE_URL: URL }))).toEqual([]);
  });

  test("uses the provider defaults, with the model first", () => {
    const env = parseEnv({ DATABASE_URL: URL, LLM_PROVIDER: "gemini", LLM_API_KEY: "k" });

    expect(modelChainIds(env)).toEqual(["gemini-3.8-flash", "gemini-3-flash-preview", "gemini-3.5-flash-lite"]);
    expect(buildModelCandidates(env).map((c) => c.id)).toEqual(modelChainIds(env));
  });

  test("env overrides the model and the fallbacks, without duplicates", () => {
    const env = parseEnv({
      DATABASE_URL: URL,
      LLM_API_KEY: "k",
      LLM_MODEL: "main-model",
      LLM_FALLBACK_MODELS: "backup-1, backup-2, main-model",
    });

    expect(modelChainIds(env)).toEqual(["main-model", "backup-1", "backup-2"]);
  });

  test.each(["gemini", "groq", "anthropic"] as const)("%s builds a model per id", (provider) => {
    const env = parseEnv({ DATABASE_URL: URL, LLM_PROVIDER: provider, LLM_API_KEY: "k" });

    expect(buildModelCandidates(env).length).toBeGreaterThan(0);
  });
});
