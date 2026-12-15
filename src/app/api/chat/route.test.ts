import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { describeWithDb } from "../../../test/db";
import { POST as ask } from "../ask/route";
import { POST as chat } from "./route";

const post = (handler: (r: Request) => Promise<Response>, body: unknown) =>
  handler(
    new Request("http://localhost/api", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const userMessage = (text: string) => ({ id: "1", role: "user", parts: [{ type: "text", text }] });

beforeAll(() => {
  vi.stubEnv("LLM_API_KEY", ""); // rule-based mode, no network
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/chat validation", () => {
  test("rejects a body that is not JSON", async () => {
    expect((await post(chat, "not json")).status).toBe(400);
  });

  test.each([[{}], [{ messages: [userMessage("hi")] }]])("rejects %j with 422", async (body) => {
    const response = await post(chat, body);

    expect(response.status).toBe(422);
    expect(await response.json()).toHaveProperty("error");
  });
});

describeWithDb("POST /api/chat", () => {
  test("streams a server-sent-events response", async () => {
    const response = await post(chat, { messages: [userMessage("What is our average order value?")] });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(body).toContain("Total revenue is");
  });
});

describeWithDb("POST /api/ask", () => {
  test("returns the full answer as JSON", async () => {
    const response = await post(ask, { question: "Which category generated the most revenue?", use_llm: false });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toMatchObject({ mode: "fallback", supported: true });
    expect(json.toolsUsed[0].name).toBe("get_revenue_by_category");
  });

  test("validates the body and the question", async () => {
    expect((await post(ask, { nope: true })).status).toBe(400);
    expect((await post(ask, { question: "hi" })).status).toBe(422);
  });
});
