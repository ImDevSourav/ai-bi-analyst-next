import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { describeWithDb } from "../../../test/db";
import { TEST_WORKSPACE_ID } from "../../../test/workspaces";
import { POST as ask } from "../ask/route";
import { POST as chat } from "./route";

const guard = vi.hoisted(() => ({ signedIn: true }));

// Authentication itself is tested in server/auth; here the routes get a ready-made context.
vi.mock("@/server/auth/api-guard", () => ({
  guardRequest: async () =>
    guard.signedIn
      ? { context: { actor: { type: "api-key", keyId: "test-key" }, workspaceId: TEST_WORKSPACE_ID, role: "member" } }
      : { response: Response.json({ error: "authentication required" }, { status: 401 }) },
}));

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
beforeEach(() => {
  guard.signedIn = true;
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("API authentication", () => {
  test.each([
    ["chat", chat, { messages: [userMessage("total revenue?")] }],
    ["ask", ask, { question: "total revenue?" }],
  ])("%s answers 401 when the caller is not authenticated", async (_name, handler, body) => {
    guard.signedIn = false;

    expect((await post(handler, body)).status).toBe(401);
  });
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
  test("streams the answer computed from the caller's workspace", async () => {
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
