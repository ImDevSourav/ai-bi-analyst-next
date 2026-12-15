"use client";

import { useState } from "react";

import type { ChartSpec, ChartType } from "@/modules/analytics/charts";

import { Card } from "../ui/card";
import { ChartView } from "./chart-view";

const LABELS: Record<ChartType, string> = { line: "Line", bar: "Bars", pie: "Donut" };

/** A chart in a card, with a switch between the ways to draw the same data. */
export function ChartCard({ spec, types, height = 280 }: { spec: ChartSpec; types: readonly ChartType[]; height?: number }) {
  const [type, setType] = useState<ChartType>(spec.chartType);
  return (
    <Card>
      <div className="relative">
        <div role="group" aria-label={`Chart style for ${spec.title}`} className="absolute top-0 right-0 z-10 flex rounded-lg border border-rule bg-surface p-0.5 text-xs">
          {types.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => setType(t)}
              className={`rounded-md px-2.5 py-1 transition-colors ${type === t ? "bg-accent text-paper" : "text-muted hover:text-ink"}`}
            >
              {LABELS[t]}
            </button>
          ))}
        </div>
        <ChartView spec={{ ...spec, chartType: type }} height={height} />
      </div>
    </Card>
  );
}
