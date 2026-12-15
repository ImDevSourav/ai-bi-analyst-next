import type { Metadata } from "next";
import { Suspense } from "react";

import { ChartCard } from "@/components/charts/chart-card";
import { ForecastChart } from "@/components/charts/forecast-chart";
import { Card } from "@/components/ui/card";
import { WaterfallChart } from "@/components/charts/waterfall-chart";
import { DateFilter } from "@/components/dashboard/date-filter";
import { InsightsList } from "@/components/dashboard/insights-list";
import { KpiStrip } from "@/components/dashboard/kpi-strip";
import { RevenueStory } from "@/components/dashboard/revenue-story";
import { TopProductsTable } from "@/components/dashboard/top-products-table";
import { EmptyWorkspace } from "@/components/dashboard/empty-workspace";
import { hasData } from "@/modules/analytics/common";
import { loadDashboard } from "@/modules/analytics/dashboard";
import { parseRange } from "@/modules/analytics/range";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { getDb, runWithWorkspace } from "@/server/db/client";

export const metadata: Metadata = { title: "Dashboard" };

type SearchParams = Promise<{ start?: string | string[]; end?: string | string[] }>;

async function DashboardContent({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  const range = parseRange(await searchParams);
  const data = await runWithWorkspace(context.workspaceId, async () =>
    (await hasData(getDb())) ? loadDashboard(range) : null,
  );
  if (!data) return <EmptyWorkspace canImport={can(context.role, "data:import")} />;

  return (
    <div className="flex flex-col gap-8">
      {data.change ? (
        <RevenueStory change={data.change} />
      ) : (
        <h1 className="text-4xl font-semibold tracking-tight">Sales overview</h1>
      )}

      <div className="flex flex-col gap-6">
        <DateFilter range={data.range} bounds={data.dataRange} />
        <KpiStrip data={data} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard spec={data.monthlyChart} types={["line", "bar"]} />
        <ChartCard spec={data.categoryChart} types={["bar", "pie"]} />
      </div>

      {(data.waterfall || data.forecast) && (
        <div className="grid gap-6 xl:grid-cols-2">
          {data.waterfall && <Card><WaterfallChart waterfall={data.waterfall} /></Card>}
          {data.forecast && <Card><ForecastChart forecast={data.forecast} /></Card>}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <TopProductsTable products={data.topProducts} />
        <InsightsList insights={data.insights} />
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-8" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-14 w-2/3 rounded bg-rule/60" />
      <div className="h-24 rounded bg-rule/40" />
      <div className="h-72 rounded bg-rule/40" />
    </div>
  );
}

export default function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
