import SwaggerParser from "@apidevtools/swagger-parser";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { GET as kpis } from "@/app/api/v1/kpis/route";
import { POST as ask } from "@/app/api/v1/ask/route";
import { GET as openapiRoute } from "@/app/api/openapi.json/route";
import { createApiKey, revokeApiKey } from "@/server/auth/api-keys";

import { describeWithDb } from "../../test/db";
import { TEST_WORKSPACE_ID } from "../../test/workspaces";
import { askResponseSchema, errorSchema, kpisResponseSchema } from "./contract";
import { buildOpenApiDocument } from "./openapi";

describe("OpenAPI document", () => {
  test("is a valid OpenAPI 3.1 document", async () => {
    const api = await SwaggerParser.validate(structuredClone(buildOpenApiDocument()) as never);

    expect((api as { openapi: string }).openapi).toBe("3.1.0");
  });

  test("documents every public endpoint with its security", () => {
    const doc = buildOpenApiDocument();

    expect(Object.keys(doc.paths).sort()).toEqual(["/api/health", "/api/mcp", "/api/v1/ask", "/api/v1/kpis"]);
    expect(doc.paths["/api/v1/ask"].post.security).toEqual([{ ApiKey: [] }]);
    expect("security" in doc.paths["/api/health"].get).toBe(false);
  });

  test("is served as JSON", async () => {
    const response = openapiRoute();

    expect(response.headers.get("content-type")).toContain("application/json");
    expect((await response.json()).info.title).toBe("AI Business Analyst API");
  });
});

let token = "";
let keyId = "";
beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  const created = await createApiKey(TEST_WORKSPACE_ID, "contract test", null);
  token = created.token;
  keyId = created.record.id;
});
afterAll(async () => {
  if (keyId) await revokeApiKey(TEST_WORKSPACE_ID, keyId);
});

const auth = () => ({ authorization: `Bearer ${token}` });

describeWithDb("API responses match the documented contract", () => {
  test("GET /api/v1/kpis", async () => {
    const response = await kpis(new Request("http://localhost/api/v1/kpis", { headers: auth() }));

    expect(response.status).toBe(200);
    expect(kpisResponseSchema.safeParse(await response.json()).success).toBe(true);
  });

  test("POST /api/v1/ask", async () => {
    const response = await ask(
      new Request("http://localhost/api/v1/ask", {
        method: "POST",
        headers: { ...auth(), "content-type": "application/json" },
        body: JSON.stringify({ question: "Show monthly revenue as a chart", use_llm: false }),
      }),
    );

    expect(response.status).toBe(200);
    const parsed = askResponseSchema.safeParse(await response.json());
    expect(parsed.error?.issues ?? []).toEqual([]);
  });

  test("errors use the documented shape", async () => {
    const missing = await kpis(new Request("http://localhost/api/v1/kpis"));
    const badBody = await ask(
      new Request("http://localhost/api/v1/ask", { method: "POST", headers: { ...auth(), "content-type": "application/json" }, body: "{}" }),
    );

    expect(missing.status).toBe(401);
    expect(errorSchema.safeParse(await missing.json()).success).toBe(true);
    expect(badBody.status).toBe(400);
    expect(errorSchema.safeParse(await badBody.json()).success).toBe(true);
  });
});
