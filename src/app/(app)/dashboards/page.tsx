import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CreateDashboardForm } from "@/components/dashboards/create-dashboard-form";
import { listDashboards } from "@/modules/dashboards/store";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

export const metadata: Metadata = { title: "Dashboards" };

async function DashboardsContent() {
  const context = await requirePageContext();
  const dashboards = await listDashboards(context.workspaceId);
  const canManage = can(context.role, "dashboards:manage");

  return (
    <section aria-labelledby="dashboards-heading" className="flex flex-col gap-6">
      <div>
        <h1 id="dashboards-heading" className="text-2xl font-semibold">Dashboards</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Saved sets of charts. Each chart is stored as a definition, so it shows current numbers every time you open it.
        </p>
      </div>
      {canManage && <CreateDashboardForm />}
      {dashboards.length === 0 ? (
        <p className="text-muted">
          {canManage ? "No dashboards yet. Create one above, or pin a chart from the analyst." : "No dashboards have been shared in this workspace yet."}
        </p>
      ) : (
        <ul className="flex max-w-2xl flex-col divide-y divide-rule border-y border-rule">
          {dashboards.map((d) => (
            <li key={d.id}>
              <Link href={`/dashboards/${d.id}`} className="flex items-baseline justify-between gap-4 py-3 hover:text-accent">
                <span className="font-semibold">{d.name}</span>
                <span className="text-sm text-muted">{d.widgetCount} {d.widgetCount === 1 ? "chart" : "charts"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DashboardsPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <DashboardsContent />
    </Suspense>
  );
}
