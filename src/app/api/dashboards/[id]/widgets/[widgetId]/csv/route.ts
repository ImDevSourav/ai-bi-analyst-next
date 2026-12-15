import { z } from "zod";

import { chartToCsv, csvFilename } from "@/modules/dashboards/csv";
import { getDashboard } from "@/modules/dashboards/store";
import { renderWidget } from "@/modules/dashboards/widgets";
import { authenticateRequest, forbidden, unauthorized } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { runWithWorkspace } from "@/server/db/client";

export async function GET(request: Request, { params }: RouteContext<"/api/dashboards/[id]/widgets/[widgetId]/csv">): Promise<Response> {
  const context = await authenticateRequest(request);
  if (!context) return unauthorized();
  if (!can(context.role, "data:read")) return forbidden();

  const ids = z.object({ id: z.uuid(), widgetId: z.uuid() }).safeParse(await params);
  if (!ids.success) return Response.json({ error: "not found" }, { status: 404 });

  const dashboard = await getDashboard(context.workspaceId, ids.data.id);
  const widget = dashboard?.widgets.find((w) => w.id === ids.data.widgetId);
  if (!widget) return Response.json({ error: "not found" }, { status: 404 });

  const spec = await runWithWorkspace(context.workspaceId, () => renderWidget(widget));
  return csvResponse(spec.title, chartToCsv(spec));
}

function csvResponse(title: string, body: string): Response {
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${csvFilename(title)}"`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
}
