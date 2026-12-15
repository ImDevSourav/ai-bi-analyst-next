import { createUIMessageStream, generateId } from "ai";

import { ask, type HistoryMessage } from "./analyst";
import type { ModelRunner } from "./llm";
import type { AnalystUIMessage, ResponseMeta } from "./ui-types";

const WORDS_PER_CHUNK = 3;
export const STREAM_ERROR_MESSAGE = "Something went wrong while analysing the data. Please try again.";

export function chunkWords(text: string, wordsPerChunk = WORDS_PER_CHUNK): string[] {
  const words = text.split(/(\s+)/); // keeps whitespace so newlines in lists survive
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += wordsPerChunk * 2) {
    chunks.push(words.slice(i, i + wordsPerChunk * 2).join(""));
  }
  return chunks.filter((chunk) => chunk.length > 0);
}

/**
 * Progress (which tool is running) streams live; the answer text is sent only
 * after the number guard has verified it, so an unverified figure is never shown.
 */
export function createAnalystStream(
  question: string,
  history: readonly HistoryMessage[],
  runner?: ModelRunner | null,
) {
  return createUIMessageStream<AnalystUIMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: "data-status", data: { type: "thinking" }, transient: true });

      const response = await ask(question, {
        history,
        runner,
        onEvent: (event) => writer.write({ type: "data-status", data: event, transient: true }),
      });

      if (response.chart) writer.write({ type: "data-chart", data: response.chart });

      const textId = generateId();
      writer.write({ type: "text-start", id: textId });
      for (const delta of chunkWords(response.answer)) {
        writer.write({ type: "text-delta", id: textId, delta });
      }
      writer.write({ type: "text-end", id: textId });

      const meta: ResponseMeta = {
        mode: response.mode,
        supported: response.supported,
        toolsUsed: response.toolsUsed,
        data: response.data,
        notes: response.notes,
        model: response.model,
      };
      writer.write({ type: "data-meta", data: meta });
    },
    onError: (error) => {
      console.error("chat stream failed", error);
      return STREAM_ERROR_MESSAGE;
    },
  });
}
