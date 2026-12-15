import { and, asc, desc, eq, sql } from "drizzle-orm";

import { withWorkspaceTx } from "@/server/db/client";
import { dashboardWidgets, dashboards } from "@/server/db/schema";

import { MAX_WIDGETS_PER_DASHBOARD, widgetDefinitionSchema, type WidgetDefinition } from "./widgets";

export class DashboardLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DashboardLimitError";
  }
}

export interface DashboardSummary {
  readonly id: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly widgetCount: number;
}

export interface StoredWidget extends WidgetDefinition {
  readonly id: string;
}

export interface DashboardView {
  readonly id: string;
  readonly name: string;
  readonly widgets: readonly StoredWidget[];
}

export async function createDashboard(workspaceId: string, name: string, createdBy: string | null): Promise<string> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const [row] = await tx.insert(dashboards).values({ workspaceId, name, createdBy }).returning({ id: dashboards.id });
    return row.id;
  });
}

export async function listDashboards(workspaceId: string): Promise<DashboardSummary[]> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const rows = await tx.select().from(dashboards).orderBy(desc(dashboards.createdAt));
    const counts = await tx
      .select({ dashboardId: dashboardWidgets.dashboardId, count: sql<number>`count(*)::int` })
      .from(dashboardWidgets)
      .groupBy(dashboardWidgets.dashboardId);
    const byDashboard = new Map(counts.map((c) => [c.dashboardId, c.count]));
    return rows.map((row) => ({ id: row.id, name: row.name, createdAt: row.createdAt, widgetCount: byDashboard.get(row.id) ?? 0 }));
  });
}

export async function getDashboard(workspaceId: string, dashboardId: string): Promise<DashboardView | null> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const [dashboard] = await tx.select().from(dashboards).where(eq(dashboards.id, dashboardId));
    if (!dashboard) return null;
    const rows = await tx
      .select()
      .from(dashboardWidgets)
      .where(eq(dashboardWidgets.dashboardId, dashboardId))
      .orderBy(asc(dashboardWidgets.position), asc(dashboardWidgets.createdAt));
    const widgets = rows.flatMap((row) => {
      const parsed = widgetDefinitionSchema.safeParse({ metric: row.metric, chartType: row.chartType, limit: row.limit });
      return parsed.success ? [{ id: row.id, ...parsed.data }] : []; // a retired metric is skipped, not fatal
    });
    return { id: dashboard.id, name: dashboard.name, widgets };
  });
}

/** Returns the widget id, or null when the dashboard does not exist in this workspace. */
export async function addWidget(workspaceId: string, dashboardId: string, definition: WidgetDefinition): Promise<string | null> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const [dashboard] = await tx.select({ id: dashboards.id }).from(dashboards).where(eq(dashboards.id, dashboardId));
    if (!dashboard) return null;
    const [{ count, next }] = await tx
      .select({
        count: sql<number>`count(*)::int`,
        next: sql<number>`coalesce(max(${dashboardWidgets.position}) + 1, 0)::int`,
      })
      .from(dashboardWidgets)
      .where(eq(dashboardWidgets.dashboardId, dashboardId));
    if (count >= MAX_WIDGETS_PER_DASHBOARD) {
      throw new DashboardLimitError(`A dashboard holds at most ${MAX_WIDGETS_PER_DASHBOARD} charts. Remove one first.`);
    }
    const [row] = await tx
      .insert(dashboardWidgets)
      .values({ workspaceId, dashboardId, metric: definition.metric, chartType: definition.chartType, limit: definition.limit, position: next })
      .returning({ id: dashboardWidgets.id });
    return row.id;
  });
}

export async function removeWidget(workspaceId: string, dashboardId: string, widgetId: string): Promise<boolean> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const rows = await tx
      .delete(dashboardWidgets)
      .where(and(eq(dashboardWidgets.id, widgetId), eq(dashboardWidgets.dashboardId, dashboardId)))
      .returning({ id: dashboardWidgets.id });
    return rows.length > 0;
  });
}

export async function deleteDashboard(workspaceId: string, dashboardId: string): Promise<boolean> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const rows = await tx.delete(dashboards).where(eq(dashboards.id, dashboardId)).returning({ id: dashboards.id });
    return rows.length > 0;
  });
}
