"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatCompact, formatMoney, formatMonthShort } from "@/lib/format";
import { toWaterfallBars, type WaterfallBar } from "@/lib/waterfall-bars";
import type { RevenueWaterfall } from "@/modules/analytics/waterfall";

const TONES: Record<WaterfallBar["tone"], string> = {
  total: "var(--series-1)",
  gain: "var(--gain)",
  loss: "var(--loss)",
};
const AXIS = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;
const MAX_LABEL_CHARS = 9;

const shorten = (label: string) =>
  /^\d{4}-\d{2}$/.test(label) ? formatMonthShort(label) : label.length > MAX_LABEL_CHARS ? `${label.slice(0, MAX_LABEL_CHARS - 1)}…` : label;

function BarTooltip({ active, payload }: { active?: boolean; payload?: { payload: WaterfallBar }[] }) {
  if (!active || !payload?.length) return null;
  const bar = payload[0].payload;
  return (
    <div className="rounded border border-rule bg-surface px-3 py-2 text-sm shadow-sm">
      <p className="font-semibold">{bar.label}</p>
      <p className="text-muted">
        {bar.tone === "total" ? "revenue" : "change"}:{" "}
        <span className={bar.tone === "loss" ? "text-loss" : bar.tone === "gain" ? "text-gain" : "text-ink"}>
          {bar.tone === "gain" ? "+" : ""}
          {formatMoney(bar.value)}
        </span>
      </p>
    </div>
  );
}

/** Revenue bridge: last month, the categories that moved it, this month. */
export function WaterfallChart({ waterfall, height = 280 }: { waterfall: RevenueWaterfall; height?: number }) {
  const bars = toWaterfallBars(waterfall.steps);
  const [hovered, setHovered] = useState<number | null>(null);
  return (
    <figure aria-label="Revenue bridge" className="m-0">
      <figcaption className="mb-3 text-sm font-semibold">What changed between {formatMonthShort(waterfall.previousMonth)} and {formatMonthShort(waterfall.month)}</figcaption>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <BarChart data={bars} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--rule)" vertical={false} />
            <XAxis dataKey="label" {...AXIS} tickFormatter={shorten} interval={0} />
            <YAxis {...AXIS} width={56} tickFormatter={(v: number) => formatCompact(v).replace(/\.00$/, "")} />
            <Tooltip content={<BarTooltip />} cursor={{ fill: "var(--accent-soft)", opacity: 0.4 }} />
            <Bar dataKey="base" stackId="bridge" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="size" stackId="bridge" maxBarSize={40} radius={[6, 6, 0, 0]} animationDuration={600} onMouseEnter={(_, i) => setHovered(i)} onMouseLeave={() => setHovered(null)}>
              {bars.map((bar, i) => (
                <Cell key={bar.label} fill={TONES[bar.tone]} fillOpacity={hovered === null || hovered === i ? 1 : 0.35} style={{ transition: "fill-opacity 150ms" }} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Revenue bridge</caption>
        <tbody>
          {waterfall.steps.map((s) => (
            <tr key={s.label}>
              <th scope="row">{s.label}</th>
              <td>{formatMoney(s.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
