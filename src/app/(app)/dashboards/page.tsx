import { LayoutDashboard, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CreateDashboardForm } from "@/components/dashboards/create-dashboard-form";
import { CARD_CLASS } from "@/components/ui/card";
import { listDashboards } from "@/modules/dashboards/store";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

export const metadata: Metadata = { title: "Dashboards" };

async function DashboardsContent() {
  const context = await requirePageContext();
  const dashboards = await listDashboards(context.workspaceId);
  const canManage = can(context.role, "dashboards:manage");

  return (
    <section aria-labelledby="dashboards-heading" className="flex flex-col gap-8">
      <div>
        <h1 id="dashboards-heading" className="text-3xl font-semibold tracking-tight">Dashboards</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Your own pages of charts. Ask the analyst for a chart, press <strong>Pin chart</strong>, and it lands here. Charts always show current numbers, and you can share a dashboard with a link.
        </p>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {canManage && (
          <li className={`${CARD_CLASS} flex flex-col gap-3 border-dashed`}>
            <span className="flex items-center gap-2 font-semibold"><Plus size={18} className="text-accent" aria-hidden /> New dashboard</span>
            <CreateDashboardForm />
            <Link href="/ask?q=Show%20monthly%20revenue%20as%20a%20chart" className="text-sm text-accent underline underline-offset-4">Or start from a chart in the analyst</Link>
          </li>
        )}
        {dashboards.map((d) => (
          <li key={d.id}>
            <Link href={`/dashboards/${d.id}`} className={`${CARD_CLASS} group flex h-full flex-col gap-2 hover:-translate-y-0.5`}>
              <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent transition-transform group-hover:scale-110"><LayoutDashboard size={18} aria-hidden /></span>
              <span className="text-lg font-semibold">{d.name}</span>
              <span className="text-sm text-muted">{d.widgetCount} {d.widgetCount === 1 ? "chart" : "charts"} · created {d.createdAt.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}</span>
            </Link>
          </li>
        ))}
      </ul>
      {dashboards.length === 0 && !canManage && <p className="text-muted">No dashboards have been shared in this workspace yet.</p>}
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
