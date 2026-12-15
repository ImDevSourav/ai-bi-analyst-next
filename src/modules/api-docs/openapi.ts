import { z } from "zod";

import { askRequestSchema, askResponseSchema, errorSchema, healthResponseSchema, kpisResponseSchema, rateLimitSchema } from "./contract";

const schema = (s: z.ZodType) => z.toJSONSchema(s, { target: "draft-2020-12" });
const json = (s: z.ZodType) => ({ "application/json": { schema: schema(s) } });

const errorResponse = (description: string) => ({ description, content: json(errorSchema) });
const AUTH_ERRORS = {
  "401": errorResponse("Missing, malformed or revoked API key"),
  "429": { description: "Rate limit exceeded", content: json(rateLimitSchema), headers: { "Retry-After": { schema: { type: "integer" } } } },
};

const SECURITY = [{ ApiKey: [] }];

export function buildOpenApiDocument(serverUrl = "/") {
  return {
    openapi: "3.1.0",
    info: {
      title: "AI Business Analyst API",
      version: "1.0.0",
      description:
        "Read-only access to a workspace's analysis. Every request is scoped to the workspace that issued the API key, and the database enforces that scope with row-level security. Answers contain only figures that were checked against the data.",
    },
    servers: [{ url: serverUrl }],
    tags: [{ name: "Analysis" }, { name: "MCP" }, { name: "Operations" }],
    paths: {
      "/api/v1/ask": {
        post: {
          tags: ["Analysis"],
          summary: "Ask a question about sales, customers or products",
          description: "Limited to 20 requests per minute per key. Requests to change data are refused.",
          operationId: "ask",
          security: SECURITY,
          requestBody: { required: true, content: json(askRequestSchema) },
          responses: {
            "200": { description: "The answer and the data behind it", content: json(askResponseSchema) },
            "400": errorResponse("Body is not { question: string }"),
            "422": errorResponse("Question is too short or too long"),
            ...AUTH_ERRORS,
          },
        },
      },
      "/api/v1/kpis": {
        get: {
          tags: ["Analysis"],
          summary: "Headline numbers",
          description: "Limited to 60 requests per minute per key.",
          operationId: "kpis",
          security: SECURITY,
          parameters: [
            { name: "start", in: "query", required: false, schema: { type: "string", format: "date" }, description: "Inclusive start date" },
            { name: "end", in: "query", required: false, schema: { type: "string", format: "date" }, description: "Inclusive end date" },
          ],
          responses: { "200": { description: "KPIs for the period", content: json(kpisResponseSchema) }, ...AUTH_ERRORS },
        },
      },
      "/api/mcp": {
        post: {
          tags: ["MCP"],
          summary: "Model Context Protocol endpoint",
          description:
            "Streamable HTTP, stateless. Point an MCP client at this URL with `Authorization: Bearer <API key>` to use the analyst's tools (top products, revenue explanation, forecast, anomalies, governed SQL). Send JSON-RPC 2.0 messages with `Accept: application/json, text/event-stream`. Limited to 60 requests per minute per key.",
          operationId: "mcp",
          security: SECURITY,
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", description: "A JSON-RPC 2.0 request" } } } },
          responses: { "200": { description: "A JSON-RPC 2.0 response", content: { "application/json": { schema: { type: "object" } } } }, ...AUTH_ERRORS },
        },
      },
      "/api/health": {
        get: {
          tags: ["Operations"],
          summary: "Service health",
          description: "No authentication. Reports database reachability, whether row-level security is enforced, and model status.",
          operationId: "health",
          responses: {
            "200": { description: "Healthy", content: json(healthResponseSchema) },
            "503": { description: "Degraded: the database is unreachable", content: json(healthResponseSchema) },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        ApiKey: { type: "http", scheme: "bearer", description: "Create a key in Settings → API keys. Keys are read-only and shown once." },
      },
    },
  };
}
