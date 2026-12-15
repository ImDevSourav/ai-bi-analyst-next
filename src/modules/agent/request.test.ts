import { describe, expect, test } from "vitest";

import { QuestionError } from "./analyst";
import { MAX_HISTORY_MESSAGES, parseChat } from "./request";

const user = (text: string) => ({ id: text, role: "user", parts: [{ type: "text", text }] });
const assistant = (text: string) => ({ id: text, role: "assistant", parts: [{ type: "text", text }] });

describe("parseChat", () => {
  test("the last user message is the question and earlier turns are history", () => {
    const { question, history } = parseChat({
      messages: [user("top products?"), assistant("Here they are."), user("and customers?")],
    });

    expect(question).toBe("and customers?");
    expect(history).toEqual([
      { role: "user", content: "top products?" },
      { role: "assistant", content: "Here they are." },
    ]);
  });

  test("ignores non-text parts such as tool calls and charts", () => {
    const message = { id: "a", role: "assistant", parts: [{ type: "data-chart", data: {} }, { type: "text", text: "ok" }] };

    expect(parseChat({ messages: [message, user("thanks a lot")] }).history).toEqual([
      { role: "assistant", content: "ok" },
    ]);
  });

  test("keeps only the most recent turns", () => {
    const messages = Array.from({ length: 20 }, (_, i) => (i % 2 ? assistant(`a${i}`) : user(`question ${i}`)));

    const { history } = parseChat({ messages: [...messages, user("final question")] });

    expect(history).toHaveLength(MAX_HISTORY_MESSAGES);
    expect(history.at(-1)?.content).toBe("a19");
  });

  test.each([
    [{}],
    [{ messages: [] }],
    [{ messages: [assistant("hi there")] }],
    [{ messages: [user("hi")] }],
    [{ messages: [user("x".repeat(501))] }],
    [null],
  ])("rejects %j", (body) => {
    expect(() => parseChat(body)).toThrow(QuestionError);
  });
});
