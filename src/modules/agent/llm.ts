/**
 * Model providers and the fallback chain.
 *
 * A request tries the model that worked last, then the rest in order. Only
 * "try another model" errors (overloaded, rate limited, timeout, model retired)
 * move on; bad requests and bad credentials stop the chain immediately.
 */
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { APICallError, type LanguageModel } from "ai";

import type { Env } from "@/server/env";
import { getEnv } from "@/server/env";

export class LlmError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LlmError";
  }
}

interface ProviderConfig {
  readonly model: string;
  /** Tried in order when the main model is overloaded, rate limited or retired. */
  readonly fallbacks: readonly string[];
  readonly create: (apiKey: string) => (modelId: string) => LanguageModel;
}

const PROVIDERS: Record<Env["LLM_PROVIDER"], ProviderConfig> = {
  gemini: {
    model: "gemini-3.8-flash",
    fallbacks: ["gemini-3-flash-preview", "gemini-3.5-flash-lite"],
    create: (apiKey) => createGoogleGenerativeAI({ apiKey }),
  },
  groq: {
    model: "llama-3.3-70b-versatile",
    fallbacks: [],
    create: (apiKey) => createGroq({ apiKey }),
  },
  anthropic: {
    model: "claude-sonnet-5-5",
    fallbacks: ["claude-haiku-5-5"],
    create: (apiKey) => createAnthropic({ apiKey }),
  },
};

const AUTH_STATUSES = new Set([401, 403]);
const RETRYABLE_STATUSES = new Set([404, 408, 429, 500, 502, 503, 504]);
const RATE_LIMIT_STATUS = 429;
const MAX_ERROR_MESSAGE = 200;

export interface ModelCandidate {
  readonly id: string;
  readonly model: LanguageModel;
}

export interface ModelRunner {
  readonly modelIds: readonly string[];
  /** Run `attempt` on the first model that works; returns the result and which model produced it. */
  run<T>(attempt: (model: LanguageModel, modelId: string) => Promise<T>): Promise<{ value: T; modelId: string }>;
}

export function modelChainIds(env: Env): string[] {
  const provider = PROVIDERS[env.LLM_PROVIDER];
  const extra = env.LLM_FALLBACK_MODELS
    ? env.LLM_FALLBACK_MODELS.split(",").map((m) => m.trim())
    : provider.fallbacks;
  const chain = [env.LLM_MODEL?.trim() || provider.model, ...extra];
  return [...new Set(chain.filter(Boolean))];
}

/** Empty when no API key is configured: the app then runs in rule-based mode. */
export function buildModelCandidates(env: Env): ModelCandidate[] {
  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) return [];
  const createModel = PROVIDERS[env.LLM_PROVIDER].create(apiKey);
  return modelChainIds(env).map((id) => ({ id, model: createModel(id) }));
}

function statusOf(error: unknown): number | undefined {
  return APICallError.isInstance(error) ? error.statusCode : undefined;
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

export function isRetryableModelError(error: unknown): boolean {
  if (isTimeout(error)) return true;
  if (!APICallError.isInstance(error)) return false;
  return error.statusCode === undefined
    ? error.isRetryable // network failure, no HTTP status
    : RETRYABLE_STATUSES.has(error.statusCode);
}

const messageOf = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_MESSAGE);

export function createModelRunner(candidates: readonly ModelCandidate[]): ModelRunner {
  // Remembers which model worked last so a flaky primary isn't retried on every question.
  let lastGoodId: string | undefined;

  return {
    modelIds: candidates.map((c) => c.id),
    async run(attempt) {
      const preferred = candidates.filter((c) => c.id === lastGoodId);
      const ordered = [...preferred, ...candidates.filter((c) => c.id !== lastGoodId)];
      let lastError: unknown;

      for (const candidate of ordered) {
        try {
          const value = await attempt(candidate.model, candidate.id);
          lastGoodId = candidate.id;
          return { value, modelId: candidate.id };
        } catch (error) {
          const status = statusOf(error);
          if (status !== undefined && AUTH_STATUSES.has(status)) {
            throw new LlmError("LLM authentication failed, check LLM_API_KEY", { cause: error });
          }
          if (!isRetryableModelError(error)) {
            throw new LlmError(`LLM API error: ${messageOf(error)}`, { cause: error });
          }
          lastError = error;
        }
      }

      if (statusOf(lastError) === RATE_LIMIT_STATUS) {
        throw new LlmError("LLM rate limit / free quota reached on all models", { cause: lastError });
      }
      throw new LlmError(`all LLM models unavailable (${candidates.map((c) => c.id).join(", ")})`, {
        cause: lastError,
      });
    },
  };
}

const runners = new Map<string, ModelRunner>();

/** One runner per configuration, so the "last model that worked" memory survives between requests. */
export function getModelRunner(env: Env = getEnv()): ModelRunner | null {
  const candidates = buildModelCandidates(env);
  if (candidates.length === 0) return null;
  const key = `${env.LLM_PROVIDER}|${env.LLM_API_KEY}|${candidates.map((c) => c.id).join(",")}`;
  const existing = runners.get(key);
  if (existing) return existing;
  const created = createModelRunner(candidates);
  runners.set(key, created);
  return created;
}
