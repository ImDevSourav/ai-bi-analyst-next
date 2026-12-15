import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PrintButton } from "@/components/dashboards/print-button";
import { CreateShareLink } from "@/components/dashboards/share-panel";
import { WidgetGrid } from "@/components/dashboards/widget-grid";
import { getDashboard } from "@/modules/dashboards/store";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { listShareLinks } from "@/server/share-links";

import { deleteDashboardAction, removeWidgetAction, revokeShareLinkAction } from "../actions";

export const metadata: Metadata = { title: "Dashboard" };

const formatDate = (date: Date) => date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

async function DashboardContent({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const dashboard = await getDashboard(context.workspaceId, id.data);
  if (!dashboard) notFound();
  const canManage = can(context.role, "dashboards:manage");
  const links = canManage ? (await listShareLinks(context.workspaceId, dashboard.id)).filter((l) => !l.revokedAt) : [];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">{dashboard.name}</h1>
        <div className="no-print flex items-center gap-3">
          <PrintButton />
        </div>
      </header>

      <WidgetGrid
        workspaceId={context.workspaceId}
        widgets={dashboard.widgets}
        csvHref={(widgetId) => `/api/dashboards/${dashboard.id}/widgets/${widgetId}/csv`}
        actions={
          canManage
            ? (widgetId) => (
                <form action={removeWidgetAction}>
                  <input type="hidden" name="dashboardId" value={dashboard.id} />
                  <input type="hidden" name="widgetId" value={widgetId} />
                  <button type="submit" className="text-loss underline underline-offset-4">Remove</button>
                </form>
              )
            : undefined
        }
      />

      {canManage && (
        <section aria-labelledby="share-heading" className="no-print flex max-w-2xl flex-col gap-4 border-t border-rule pt-6">
          <div>
            <h2 id="share-heading" className="text-xl font-semibold">Share</h2>
            <p className="mt-1 text-muted">
              Anyone with a link can view this dashboard (read only, no sign-in) until it expires in 30 days or you revoke it.
            </p>
          </div>
          <CreateShareLink dashboardId={dashboard.id} />
          {links.length > 0 && (
            <ul className="flex flex-col gap-2 text-sm">
              {links.map((link) => (
                <li key={link.id} className="flex items-center justify-between gap-4 border-b border-rule/60 pb-2">
                  <span>Link <code>{link.id}…</code> · created {formatDate(link.createdAt)} · expires {formatDate(link.expiresAt)}</span>
                  <form action={revokeShareLinkAction}>
                    <input type="hidden" name="dashboardId" value={dashboard.id} />
                    <input type="hidden" name="linkId" value={link.id} />
                    <button type="submit" className="text-loss underline underline-offset-4">Revoke</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={deleteDashboardAction} className="pt-4">
            <input type="hidden" name="dashboardId" value={dashboard.id} />
            <button type="submit" className="text-sm text-loss underline underline-offset-4">Delete this dashboard</button>
          </form>
        </section>
      )}
    </div>
  );
}

export default function DashboardPage({ params }: PageProps<"/dashboards/[id]">) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <DashboardContent params={params} />
    </Suspense>
  );
}
