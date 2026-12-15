import { afterAll, beforeAll, expect, test } from "vitest";

import golden from "@/modules/analytics/__fixtures__/golden.json";
import { TOOLS } from "@/modules/agent/tools";
import { createApiKey, revokeApiKey } from "@/server/auth/api-keys";

import { describeWithDb } from "../../../test/db";
import { TEST_WORKSPACE_ID } from "../../../test/workspaces";
import { DELETE, GET, POST } from "./route";

let token = "";
let keyId = "";

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  const created = await createApiKey(TEST_WORKSPACE_ID, "mcp test key", null);
  token = created.token;
  keyId = created.record.id;
});

afterAll(async () => {
  if (keyId) await revokeApiKey(TEST_WORKSPACE_ID, keyId);
});

let nextId = 1;
const rpc = (method: string, params: unknown, authorization: string | null = `Bearer ${token}`) =>
  POST(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(authorization ? { authorization } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
    }),
  );

const call = async (name: string, args: unknown) => {
  const body = await (await rpc("tools/call", { name, arguments: args })).json();
  return body.result as { isError?: boolean; content: { type: string; text: string }[] };
};

describeWithDb("MCP endpoint", () => {
  test("rejects a call with no key or a wrong key", async () => {
    expect((await rpc("tools/list", {}, null)).status).toBe(401);
    expect((await rpc("tools/list", {}, "Bearer biak_nope")).status).toBe(401);
  });

  test("is stateless: only POST is allowed", () => {
    expect(GET().status).toBe(405);
    expect(DELETE().status).toBe(405);
  });

  test("lists every analyst tool, read-only", async () => {
    const body = await (await rpc("tools/list", {})).json();

    const tools = body.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(TOOLS.map((t) => t.name).sort());
    expect(tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  test("runs a tool and returns the same numbers as the golden data", async () => {
    const result = await call("get_top_products", { limit: 1 });

    const [top] = JSON.parse(result.content[0].text);
    expect(result.isError).toBeUndefined();
    expect(top.name).toBe(golden.top_products_revenue[0].name);
  });

  test("bad arguments come back as a tool error, not a crash", async () => {
    const result = await call("get_top_products", { limit: 5000 });

    expect(result.isError).toBe(true);
  });

  test("the governed SQL gate applies to MCP callers too", async () => {
    const result = await call("run_sql_query", { sql: 'select email from "user"' });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/not available/);
  });

  test("a revoked key stops working", async () => {
    const extra = await createApiKey(TEST_WORKSPACE_ID, "short lived", null);
    await revokeApiKey(TEST_WORKSPACE_ID, extra.record.id);

    expect((await rpc("tools/list", {}, `Bearer ${extra.token}`)).status).toBe(401);
  });
});
