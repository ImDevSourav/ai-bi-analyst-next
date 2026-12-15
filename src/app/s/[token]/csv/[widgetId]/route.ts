import { z } from "zod";

import { chartToCsv, csvFilename } from "@/modules/dashboards/csv";
import { getDashboard } from "@/modules/dashboards/store";
import { renderWidget } from "@/modules/dashboards/widgets";
import { runWithWorkspace } from "@/server/db/client";
import { rateLimitResponse } from "@/server/rate-limit";
import { clientIp } from "@/server/request-ip";
import { resolveShareLink } from "@/server/share-links";

const REQUESTS_PER_MINUTE = 30;
const WINDOW_SECONDS = 60;

export async function GET(request: Request, { params }: RouteContext<"/s/[token]/csv/[widgetId]">): Promise<Response> {
  const limited = await rateLimitResponse({ key: `share:${clientIp(request.headers)}`, limit: REQUESTS_PER_MINUTE, windowSeconds: WINDOW_SECONDS });
  if (limited) return limited;

  const { token, widgetId } = await params;
  const id = z.uuid().safeParse(widgetId);
  const target = await resolveShareLink(token);
  if (!id.success || !target) return Response.json({ error: "not found" }, { status: 404 });

  const dashboard = await getDashboard(target.workspaceId, target.dashboardId);
  const widget = dashboard?.widgets.find((w) => w.id === id.data);
  if (!widget) return Response.json({ error: "not found" }, { status: 404 });

  const spec = await runWithWorkspace(target.workspaceId, () => renderWidget(widget));
  return new Response(chartToCsv(spec), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${csvFilename(spec.title)}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
    },
  });
}
