/**
 * The public API's request and response shapes, written once. The OpenAPI document is generated from
 * these, and contract tests parse real responses with them, so the docs cannot drift from the code.
 */
import { z } from "zod";

import { askRequestSchema } from "@/modules/agent/request";
import { CHART_METRICS, CHART_TYPES } from "@/modules/analytics";

export { askRequestSchema };

const period = z.object({ start: z.string().nullable(), end: z.string().nullable() });

export const kpisResponseSchema = z.object({
  revenue: z.number().describe("Completed-order revenue in the period"),
  orders: z.number().int(),
  average_order_value: z.number(),
  customers: z.number().int().describe("Customers in the workspace"),
  purchasing_customers: z.number().int().describe("Customers with a completed order in the period"),
  data_start: z.string().nullable().describe("First order date, or null for an empty workspace"),
  data_end: z.string().nullable(),
  period,
});

export const askResponseSchema = z.object({
  question: z.string(),
  answer: z.string().describe("Every figure in it was checked against the data"),
  mode: z.enum(["llm", "fallback", "rejected"]),
  supported: z.boolean().describe("false when no data tool could answer"),
  toolsUsed: z.array(z.object({ name: z.string(), args: z.record(z.string(), z.unknown()) })),
  data: z.unknown().describe("Data behind the answer, shaped by the last tool used"),
  chart: z
    .object({
      metric: z.enum(CHART_METRICS),
      chartType: z.enum(CHART_TYPES),
      title: z.string(),
      yLabel: z.string(),
      points: z.array(z.object({ label: z.string(), value: z.number() })),
      data: z.array(z.unknown()),
    })
    .nullable(),
  notes: z.array(z.string()).describe("Why a fallback or replacement happened, if it did"),
  model: z.string().nullable(),
});

export const errorSchema = z.object({ error: z.string() });
export const rateLimitSchema = z.object({ error: z.string(), retry_after_seconds: z.number().int() });

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  database: z.boolean(),
  rowLevelSecurity: z.boolean(),
  llm: z.object({
    enabled: z.boolean(),
    provider: z.string().nullable(),
    model: z.string().nullable(),
    fallbackModels: z.array(z.string()),
  }),
});
