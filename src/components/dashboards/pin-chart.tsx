"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { pinChartAction, type PinResult } from "@/app/(app)/dashboards/actions";
import type { ChartSpec } from "@/modules/analytics/charts";

const NEW_DASHBOARD = "new";
const TOP_N_METRICS = new Set<ChartSpec["metric"]>(["top_products", "top_customers"]);
const DEFAULT_LIMIT = 5;

export interface PinTarget {
  readonly id: string;
  readonly name: string;
}

export function PinChart({ spec, dashboards }: { spec: ChartSpec; dashboards: readonly PinTarget[] }) {
  const [choice, setChoice] = useState(dashboards[0]?.id ?? NEW_DASHBOARD);
  const [newName, setNewName] = useState("");
  const [result, setResult] = useState<PinResult | null>(null);
  const [pending, startTransition] = useTransition();

  function pin() {
    const limit = TOP_N_METRICS.has(spec.metric) ? Math.max(1, spec.points.length) : DEFAULT_LIMIT;
    const chart = { metric: spec.metric, chartType: spec.chartType, limit };
    startTransition(async () => {
      setResult(await pinChartAction(choice === NEW_DASHBOARD ? { newName, chart } : { dashboardId: choice, chart }));
    });
  }

  if (result?.ok) {
    return (
      <p role="status" className="text-sm">
        Pinned to <Link href={`/dashboards/${result.dashboardId}`} className="underline underline-offset-4">{result.name}</Link>.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-end gap-2 text-sm">
      <label className="flex flex-col gap-1 text-muted">
        Pin to dashboard
        <select value={choice} onChange={(e) => setChoice(e.target.value)} className="rounded border border-rule bg-surface px-2 py-1.5 text-ink">
          {dashboards.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
          <option value={NEW_DASHBOARD}>New dashboard…</option>
        </select>
      </label>
      {choice === NEW_DASHBOARD && (
        <label className="flex flex-col gap-1 text-muted">
          Name
          <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} className="rounded border border-rule bg-surface px-2 py-1.5 text-ink" />
        </label>
      )}
      <button type="button" onClick={pin} disabled={pending || (choice === NEW_DASHBOARD && newName.trim() === "")} className="rounded border border-rule px-3 py-1.5 font-semibold hover:bg-accent-soft disabled:opacity-60">
        Pin chart
      </button>
      {result && !result.ok && <p role="alert" className="w-full text-loss">{result.error}</p>}
    </div>
  );
}
