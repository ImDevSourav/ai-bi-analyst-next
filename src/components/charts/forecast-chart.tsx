"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatCompact, formatMoney, formatMonthShort } from "@/lib/format";
import type { RevenueForecast } from "@/modules/analytics/forecast";

const AXIS = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;

interface Row {
  month: string;
  history: number | null;
  projected: number | null;
  band: [number, number] | null;
}

function toRows(forecast: RevenueForecast): Row[] {
  const history: Row[] = forecast.history.map((h) => ({ month: h.month, history: h.value, projected: null, band: null }));
  const last = history.at(-1);
  // Start the dashed line at the last real month so the two lines join.
  if (last) last.projected = last.history;
  const future: Row[] = forecast.forecast.map((f) => ({ month: f.month, history: null, projected: f.value, band: [f.low, f.high] }));
  return [...history, ...future];
}

function ForecastTooltip({ active, payload, label }: { active?: boolean; payload?: { payload: Row }[]; label?: string }) {
  if (!active || !payload?.length || !label) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded border border-rule bg-surface px-3 py-2 text-sm shadow-sm">
      <p className="font-semibold">{formatMonthShort(label)}</p>
      {row.history !== null && <p className="text-muted">revenue: <span className="text-ink">{formatMoney(row.history)}</span></p>}
      {row.band && row.projected !== null && (
        <p className="text-muted">
          projected: <span className="text-ink">{formatMoney(row.projected)}</span>
          <span className="block">95% range {formatMoney(row.band[0])} to {formatMoney(row.band[1])}</span>
        </p>
      )}
    </div>
  );
}

/** Past months as a line, the projection dashed, and the 95% range shaded. */
export function ForecastChart({ forecast, height = 280 }: { forecast: RevenueForecast; height?: number }) {
  const rows = toRows(forecast);
  return (
    <figure aria-label="Revenue outlook" className="m-0">
      <figcaption className="mb-3 text-sm font-semibold">Revenue outlook, next {forecast.forecast.length} months</figcaption>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--rule)" vertical={false} />
            <XAxis dataKey="month" {...AXIS} tickFormatter={formatMonthShort} minTickGap={24} />
            <YAxis {...AXIS} width={56} tickFormatter={(v: number) => formatCompact(v).replace(/\.00$/, "")} />
            <Tooltip content={<ForecastTooltip />} />
            <Area dataKey="band" stroke="none" fill="var(--series-1)" fillOpacity={0.15} isAnimationActive={false} />
            <Line dataKey="history" stroke="var(--series-1)" strokeWidth={2.5} dot={{ r: 2.5 }} connectNulls={false} isAnimationActive={false} />
            <Line dataKey="projected" stroke="var(--series-1)" strokeWidth={2.5} strokeDasharray="6 5" dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 max-w-xl text-sm text-muted">
        {forecast.backtestErrorPct === null
          ? "Not enough history to test this projection."
          : `Forecasting the last 3 known months blind missed by ${forecast.backtestErrorPct}% on average.`}{" "}
        {forecast.note}
      </p>
      <table className="sr-only">
        <caption>Projected revenue</caption>
        <tbody>
          {forecast.forecast.map((f) => (
            <tr key={f.month}>
              <th scope="row">{f.month}</th>
              <td>{formatMoney(f.value)}, range {formatMoney(f.low)} to {formatMoney(f.high)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
