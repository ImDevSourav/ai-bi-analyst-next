import { customerSummary, dataRange, parseRange, salesSummary } from "@/modules/analytics";
import { guardRequest } from "@/server/auth/api-guard";
import { getDb, runWithWorkspace } from "@/server/db/client";

const REQUESTS_PER_MINUTE = 60;

export async function GET(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, "kpis", REQUESTS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;

  const params = new URL(request.url).searchParams;
  const range = parseRange({ start: params.get("start") ?? undefined, end: params.get("end") ?? undefined });

  const body = await runWithWorkspace(guarded.context.workspaceId, async () => {
    const [summary, customers] = await Promise.all([salesSummary(range), customerSummary()]);
    const bounds = await dataRange(getDb()).catch(() => null); // an empty workspace has no data yet
    return {
      revenue: summary.revenue,
      orders: summary.orders,
      average_order_value: summary.averageOrderValue,
      customers: customers.totalCustomers,
      purchasing_customers: summary.purchasingCustomers,
      data_start: bounds?.start ?? null,
      data_end: bounds?.end ?? null,
      period: summary.period,
    };
  });
  return Response.json(body);
}
