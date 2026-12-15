import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PrintButton } from "@/components/dashboards/print-button";
import { WidgetGrid } from "@/components/dashboards/widget-grid";
import { getDashboard } from "@/modules/dashboards/store";
import { consumeRateLimit } from "@/server/rate-limit";
import { clientIp } from "@/server/request-ip";
import { resolveShareLink } from "@/server/share-links";

// A shared link is a secret: keep it out of search results and out of Referer headers.
export const metadata: Metadata = {
  title: "Shared dashboard",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const REQUESTS_PER_MINUTE = 30;
const WINDOW_SECONDS = 60;

async function SharedDashboard({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const limit = await consumeRateLimit({ key: `share:${clientIp(await headers())}`, limit: REQUESTS_PER_MINUTE, windowSeconds: WINDOW_SECONDS });
  if (!limit.allowed) {
    return <p role="alert" className="text-muted">Too many requests. Try again in {limit.retryAfterSeconds} seconds.</p>;
  }

  const target = await resolveShareLink(token);
  if (!target) notFound();
  const dashboard = await getDashboard(target.workspaceId, target.dashboardId);
  if (!dashboard) notFound();

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{dashboard.name}</h1>
          <p className="mt-1 text-sm text-muted">Shared read-only view. Figures are live at the time you opened this page.</p>
        </div>
        <PrintButton />
      </header>
      <WidgetGrid workspaceId={target.workspaceId} widgets={dashboard.widgets} csvHref={(widgetId) => `/s/${token}/csv/${widgetId}`} />
    </div>
  );
}

export default function SharedDashboardPage({ params }: PageProps<"/s/[token]">) {
  return (
    <main className="mx-auto max-w-[1100px] px-5 py-10 md:px-10">
      <Suspense fallback={<div className="h-72 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
        <SharedDashboard params={params} />
      </Suspense>
    </main>
  );
}
