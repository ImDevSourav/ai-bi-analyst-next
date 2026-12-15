import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";

import type { ModelCandidate } from "@/modules/agent/llm";

export type ScriptStep =
  | { text: string }
  | { toolCalls: { name: string; args: unknown; id?: string }[] }
  | Error;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

/** Plays back a fixed list of assistant turns and records every prompt it was sent. */
export function scriptedModel(script: readonly ScriptStep[]) {
  const remaining = [...script];
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const step = remaining.shift();
      if (!step) throw new Error("scripted model ran out of steps");
      if (step instanceof Error) throw step;
      if ("text" in step) {
        return {
          content: [{ type: "text" as const, text: step.text }],
          finishReason: { unified: "stop" as const, raw: undefined },
          usage: USAGE,
          warnings: [],
        };
      }
      return {
        content: step.toolCalls.map((c, i) => ({
          type: "tool-call" as const,
          toolCallId: c.id ?? `call_${i + 1}`,
          toolName: c.name,
          input: JSON.stringify(c.args),
        })),
        finishReason: { unified: "tool-calls" as const, raw: undefined },
        usage: USAGE,
        warnings: [],
      };
    },
  });
}

export const candidateOf = (id: string, model: ModelCandidate["model"]): ModelCandidate => ({ id, model });

export const apiError = (statusCode: number) =>
  new APICallError({
    message: `status ${statusCode}`,
    url: "https://example.test",
    requestBodyValues: {},
    statusCode,
  });
