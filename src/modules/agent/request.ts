import { z } from "zod";

import { QuestionError, validateQuestion, type HistoryMessage } from "./analyst";

export const MAX_HISTORY_MESSAGES = 8;

const partSchema = z.looseObject({ type: z.string(), text: z.string().optional() });
const messageSchema = z.looseObject({
  role: z.enum(["user", "assistant", "system"]),
  parts: z.array(partSchema),
});
export const chatBodySchema = z.object({ messages: z.array(messageSchema).min(1) });

const textOf = (message: z.infer<typeof messageSchema>): string =>
  message.parts
    .filter((p) => p.type === "text")
    .map((p) => p.text ?? "")
    .join("")
    .trim();

/** Latest user message becomes the question; earlier text turns become memory. */
export function parseChat(body: unknown): { question: string; history: HistoryMessage[] } {
  const parsed = chatBodySchema.safeParse(body);
  if (!parsed.success) throw new QuestionError("request must include a non-empty messages array");

  const turns = parsed.data.messages
    .filter((m): m is typeof m & { role: "user" | "assistant" } => m.role !== "system")
    .map((m) => ({ role: m.role, content: textOf(m) }))
    .filter((m) => m.content.length > 0);

  const last = turns.at(-1);
  if (last?.role !== "user") throw new QuestionError("the last message must be from the user");

  return {
    question: validateQuestion(last.content),
    history: turns.slice(0, -1).slice(-MAX_HISTORY_MESSAGES),
  };
}

/** Body of `POST /api/ask` and `POST /api/v1/ask`. */
export const askRequestSchema = z.object({
  question: z.string().describe("The question, 3 to 500 characters"),
  use_llm: z.boolean().default(true).describe("false forces deterministic rule-based answers"),
});
