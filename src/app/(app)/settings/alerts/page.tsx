import type { Metadata } from "next";
import { Suspense } from "react";

import { AlertsForm } from "@/components/settings/alerts-form";
import { findRecentAnomalies } from "@/modules/analytics";
import { emailConfigured } from "@/server/alerts/delivery";
import { getAlertSettings } from "@/server/alerts/settings";
import { requirePageContext } from "@/server/auth/context";
import { runWithWorkspace } from "@/server/db/client";

export const metadata: Metadata = { title: "Alerts" };

const ANOMALY_WINDOW_DAYS = 14;
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function recentAnomalies(workspaceId: string) {
  // A workspace with no orders yet has nothing to compare, which is not an error here.
  return runWithWorkspace(workspaceId, () => findRecentAnomalies(ANOMALY_WINDOW_DAYS)).catch(() => null);
}

async function AlertsContent() {
  const context = await requirePageContext("alerts:manage");
  const [settings, recent] = await Promise.all([getAlertSettings(context.workspaceId), recentAnomalies(context.workspaceId)]);

  return (
    <section aria-labelledby="alerts-heading" className="flex flex-col gap-8">
      <div>
        <h2 id="alerts-heading" className="text-xl font-semibold">Alerts and digests</h2>
        <p className="mt-1 max-w-2xl text-muted">
          A weekly summary by email and Slack, with days whose revenue was unusual for that weekday.
        </p>
      </div>

      <AlertsForm enabled={settings.enabled} recipients={settings.recipients} hasSlackWebhook={settings.hasSlackWebhook} emailAvailable={emailConfigured()} />

      <div className="max-w-2xl border-t border-rule pt-6">
        <h3 className="font-semibold">Unusual days in the last {ANOMALY_WINDOW_DAYS} days of data</h3>
        {recent === null ? (
          <p className="mt-2 text-muted">Add data first, then unusual days will show here.</p>
        ) : recent.anomalies.length === 0 ? (
          <p className="mt-2 text-muted">Nothing unusual between {recent.window.start} and {recent.window.end}.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {recent.anomalies.map((a) => (
              <li key={a.date}>
                <span className={a.direction === "drop" ? "text-loss" : "text-verified"}>{a.direction === "drop" ? "Drop" : "Spike"}</span>{" "}
                on {a.date}: revenue {money(a.value)} against about {money(a.expected)} for that weekday.
              </li>
            ))}
          </ul>
        )}
        {recent && <p className="mt-3 text-sm text-muted">{recent.method}</p>}
      </div>
    </section>
  );
}

export default function AlertsPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <AlertsContent />
    </Suspense>
  );
}
