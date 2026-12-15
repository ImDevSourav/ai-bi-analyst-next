/**
 * The only things the LLM is allowed to do. Each tool has a Zod input schema, so
 * bad arguments are rejected before anything touches the database. The registry
 * is framework-agnostic: the AI SDK, the rule-based fallback and (later) the MCP
 * server all call the same `execute`.
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod";

import {
  AnalyticsInputError,
  CHART_METRICS,
  CHART_TYPES,
  buildChart,
  customerSummary,
  explainRevenueChange,
  findRecentAnomalies,
  MAX_WINDOW_DAYS,
  forecastRevenue,
  MAX_HORIZON_MONTHS,
  MAX_SQL_LENGTH,
  inactiveCustomers,
  lowPerformingProducts,
  monthlyRevenue,
  runGovernedQuery,
  SCHEMA_DOC,
  revenueByCategory,
  salesSummary,
  topCustomers,
  topProducts,
  type DateRange,
} from "@/modules/analytics";

export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

export interface ToolResult {
  readonly name: string;
  readonly args: Record<string, unknown>;
  readonly data: unknown;
}

export interface RegisteredTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType;
  execute(rawArgs: unknown): Promise<ToolResult>;
}

const MAX_LIMIT = 50;
const MAX_CHART_LIMIT = 20;
const MIN_DAYS = 7;
const MAX_DAYS = 730;

const dateRangeShape = {
  start_date: z.iso.date().optional().describe("inclusive start, YYYY-MM-DD"),
  end_date: z.iso.date().optional().describe("inclusive end, YYYY-MM-DD"),
};
const dateRangeSchema = z.object(dateRangeShape);
const limitSchema = z.object({ limit: z.number().int().min(1).max(MAX_LIMIT).default(5) });

type DateRangeArgs = z.infer<typeof dateRangeSchema>;
const toRange = (a: DateRangeArgs): DateRange => ({ start: a.start_date, end: a.end_date });

const withoutUndefined = (args: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));

function defineTool<S extends z.ZodType>(
  name: string,
  description: string,
  inputSchema: S,
  run: (args: z.infer<S>) => Promise<unknown>,
): RegisteredTool {
  return {
    name,
    description,
    inputSchema,
    async execute(rawArgs) {
      const parsed = inputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) {
        throw new ToolError(`invalid arguments for ${name}: ${z.prettifyError(parsed.error)}`);
      }
      try {
        const data = await run(parsed.data);
        return { name, args: withoutUndefined(parsed.data as Record<string, unknown>), data };
      } catch (error) {
        if (error instanceof AnalyticsInputError) throw new ToolError(error.message);
        throw error;
      }
    },
  };
}

export const TOOLS: readonly RegisteredTool[] = [
  defineTool(
    "get_sales_metrics",
    "Total revenue, number of orders, average order value, units sold and order status counts, optionally for a date range.",
    dateRangeSchema,
    (a) => salesSummary(toRange(a)),
  ),
  defineTool(
    "get_monthly_revenue",
    "Revenue, orders, AOV and active customers for each month.",
    dateRangeSchema,
    (a) => monthlyRevenue(toRange(a)),
  ),
  defineTool(
    "get_revenue_by_category",
    "Revenue, orders, units and revenue share per product category.",
    dateRangeSchema,
    (a) => revenueByCategory(toRange(a)),
  ),
  defineTool(
    "get_top_products",
    "Best products ranked by revenue or by units sold.",
    z.object({
      ...dateRangeShape,
      limit: z.number().int().min(1).max(MAX_LIMIT).default(5),
      by: z.enum(["revenue", "units"]).default("revenue"),
    }),
    (a) => topProducts(a.limit, a.by, toRange(a)),
  ),
  defineTool(
    "get_low_performing_products",
    "Products with the lowest revenue (including zero sales).",
    limitSchema,
    (a) => lowPerformingProducts(a.limit),
  ),
  defineTool(
    "get_customer_metrics",
    "Customer counts: total, with purchases, new in latest month, repeat, one-time, never purchased, inactive.",
    z.object({
      inactive_days: z
        .number()
        .int()
        .min(MIN_DAYS)
        .max(MAX_DAYS)
        .optional()
        .describe("days without a purchase to count as inactive"),
    }),
    (a) => customerSummary(a.inactive_days),
  ),
  defineTool(
    "get_inactive_customers",
    "Customers who have not purchased within N days, most valuable first.",
    z.object({
      days: z.number().int().min(MIN_DAYS).max(MAX_DAYS).optional(),
      limit: z.number().int().min(1).max(MAX_LIMIT).default(10),
    }),
    (a) => inactiveCustomers(a.days, a.limit),
  ),
  defineTool(
    "get_top_customers",
    "Customers with the highest lifetime revenue.",
    limitSchema,
    (a) => topCustomers(a.limit),
  ),
  defineTool(
    "explain_revenue_change",
    "Multi-step investigation of why revenue went up or down in a month vs the previous month: orders, AOV, volume vs AOV effect, categories, products, customer activity.",
    z.object({
      month: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must look like YYYY-MM")
        .optional()
        .describe("month to explain, YYYY-MM. Leave empty for the latest complete month"),
    }),
    (a) => explainRevenueChange(a.month),
  ),
  defineTool(
    "forecast_revenue",
    "Project revenue for the next 1 to 6 months with a 95% range and a measured accuracy note. Use for questions about the future, forecasts, outlook or projections.",
    z.object({ months: z.number().int().min(1).max(MAX_HORIZON_MONTHS).default(3) }),
    (a) => forecastRevenue(a.months),
  ),
  defineTool(
    "find_anomalies",
    "Days in the recent past whose revenue was unusually high or low for that weekday. Use for questions about unusual days, spikes, drops or outliers.",
    z.object({ days: z.number().int().min(MIN_DAYS).max(MAX_WINDOW_DAYS).default(14).describe("how many of the latest days to check") }),
    (a) => findRecentAnomalies(a.days),
  ),
  defineTool(
    "run_sql_query",
    `Run one read-only SQL SELECT for a question no other tool answers (custom groupings, filters, joins). Prefer the other tools whenever one fits. At most 100 rows are returned. ${SCHEMA_DOC}`,
    z.object({
      sql: z.string().min(1).max(MAX_SQL_LENGTH).describe("a single PostgreSQL SELECT statement, no semicolons"),
    }),
    (a) => runGovernedQuery(a.sql),
  ),
  defineTool(
    "generate_chart",
    "Create a chart from the data. Use whenever the user asks for a chart, graph or plot.",
    z.object({
      metric: z.enum(CHART_METRICS),
      chart_type: z
        .enum(CHART_TYPES)
        .optional()
        .describe("line, bar or pie. Leave empty for a sensible default"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(MAX_CHART_LIMIT)
        .default(5)
        .describe("only for top_products / top_customers"),
    }),
    (a) => buildChart(a.metric, a.chart_type, a.limit),
  ),
];

const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export function runTool(name: string, rawArgs?: unknown): Promise<ToolResult> {
  const found = BY_NAME.get(name);
  if (!found) return Promise.reject(new ToolError(`unknown tool: ${name}`));
  return found.execute(rawArgs);
}

/** What the model sees: chart points duplicate the data, so leave them out. */
function forModel(result: ToolResult): unknown {
  const data = result.data;
  if (data !== null && typeof data === "object" && "points" in data) {
    return Object.fromEntries(Object.entries(data).filter(([key]) => key !== "points"));
  }
  return data;
}

export interface ToolHooks {
  onStart?: (name: string, args: unknown) => void;
  onResult: (result: ToolResult) => void;
}

/** Wrap the registry as AI SDK tools, reporting every successful result to `hooks`. */
export function toAiTools(hooks: ToolHooks): ToolSet {
  const entries = TOOLS.map((def) => [
    def.name,
    tool({
      description: def.description,
      inputSchema: def.inputSchema,
      execute: async (input: unknown) => {
        hooks.onStart?.(def.name, input);
        const result = await def.execute(input);
        hooks.onResult(result);
        return forModel(result);
      },
    }),
  ]);
  return Object.fromEntries(entries) as ToolSet;
}
