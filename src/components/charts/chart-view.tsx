"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatCompact, formatCount, formatMoney, formatMonthShort } from "@/lib/format";
import type { ChartSpec } from "@/modules/analytics/charts";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)"];
const HORIZONTAL_METRICS = new Set<ChartSpec["metric"]>(["revenue_by_category", "top_products", "top_customers"]);
const LABEL_WIDTH = 150;
const MAX_LABEL_CHARS = 22;

const isMoney = (spec: ChartSpec) => /revenue|order value/.test(spec.yLabel);
const isMonthly = (spec: ChartSpec) => spec.points.every((p) => /^\d{4}-\d{2}$/.test(p.label));
const truncate = (label: string) => (label.length > MAX_LABEL_CHARS ? `${label.slice(0, MAX_LABEL_CHARS - 1)}…` : label);

const AXIS = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;

function ChartTooltip({ spec, active, payload, label }: {
  spec: ChartSpec;
  active?: boolean;
  payload?: { value?: number; name?: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const value = payload[0].value ?? 0;
  const title = label ?? payload[0].name ?? "";
  return (
    <div className="rounded border border-rule bg-surface px-3 py-2 text-sm shadow-sm">
      <p className="font-semibold">{isMonthly(spec) && label ? formatMonthShort(label) : title}</p>
      <p className="text-muted">
        {spec.yLabel}: <span className="text-ink">{isMoney(spec) ? formatMoney(value) : formatCount(value)}</span>
      </p>
    </div>
  );
}

function Cartesian({ spec }: { spec: ChartSpec }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const horizontal = HORIZONTAL_METRICS.has(spec.metric);
  const money = isMoney(spec);
  const tickFormat = (v: number) => (money ? formatCompact(v).replace(/\.00$/, "") : formatCount(v));
  const tooltip = <Tooltip content={<ChartTooltip spec={spec} />} cursor={{ fill: "var(--accent-soft)", opacity: 0.5 }} />;

  if (spec.chartType === "line") {
    return (
      <AreaChart data={spec.points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={`fill-${spec.metric}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--rule)" vertical={false} />
        <XAxis dataKey="label" {...AXIS} tickFormatter={(l: string) => (isMonthly(spec) ? formatMonthShort(l) : l)} minTickGap={24} />
        <YAxis {...AXIS} width={56} tickFormatter={tickFormat} />
        <Tooltip content={<ChartTooltip spec={spec} />} cursor={{ stroke: "var(--accent)", strokeDasharray: "4 4" }} />
        <Area type="monotone" dataKey="value" stroke="var(--series-1)" strokeWidth={2.5} fill={`url(#fill-${spec.metric})`} dot={{ r: 3 }} activeDot={{ r: 6, strokeWidth: 2, stroke: "var(--surface)" }} animationDuration={600} />
      </AreaChart>
    );
  }

  return (
    <BarChart data={spec.points} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
      <CartesianGrid stroke="var(--rule)" horizontal={!horizontal} vertical={horizontal} />
      {horizontal ? (
        <>
          <XAxis type="number" {...AXIS} tickFormatter={tickFormat} />
          <YAxis type="category" dataKey="label" {...AXIS} width={LABEL_WIDTH} tickFormatter={truncate} />
        </>
      ) : (
        <>
          <XAxis dataKey="label" {...AXIS} tickFormatter={truncate} />
          <YAxis {...AXIS} width={56} tickFormatter={tickFormat} />
        </>
      )}
      {tooltip}
      <Bar
        dataKey="value"
        radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]}
        maxBarSize={32}
        animationDuration={600}
        onMouseEnter={(_, index) => setHovered(index)}
        onMouseLeave={() => setHovered(null)}
      >
        {spec.points.map((p, index) => (
          <Cell key={p.label} fill="var(--series-1)" fillOpacity={hovered === null || hovered === index ? 1 : 0.35} style={{ transition: "fill-opacity 150ms" }} />
        ))}
      </Bar>
    </BarChart>
  );
}

function Donut({ spec }: { spec: ChartSpec }) {
  const [hovered, setHovered] = useState<number | null>(null);
  return (
    <PieChart>
      <Tooltip content={<ChartTooltip spec={spec} />} />
      <Pie data={spec.points} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="var(--surface)" animationDuration={600} onMouseEnter={(_, i) => setHovered(i)} onMouseLeave={() => setHovered(null)}>
        {spec.points.map((p, i) => (
          <Cell key={p.label} fill={SERIES[i % SERIES.length]} fillOpacity={hovered === null || hovered === i ? 1 : 0.35} style={{ transition: "fill-opacity 150ms" }} />
        ))}
      </Pie>
    </PieChart>
  );
}

export function ChartView({ spec, height = 280 }: { spec: ChartSpec; height?: number }) {
  const format = isMoney(spec) ? formatMoney : formatCount;
  return (
    <figure aria-label={spec.title} className="m-0">
      <figcaption className="mb-3 text-sm font-semibold">{spec.title}</figcaption>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          {spec.chartType === "pie" ? <Donut spec={spec} /> : <Cartesian spec={spec} />}
        </ResponsiveContainer>
      </div>
      {spec.chartType === "pie" && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {spec.points.map((p, i) => (
            <li key={p.label} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} aria-hidden />
              {p.label}
            </li>
          ))}
        </ul>
      )}
      <table className="sr-only">
        <caption>{spec.title}</caption>
        <tbody>
          {spec.points.map((p) => (
            <tr key={p.label}>
              <th scope="row">{p.label}</th>
              <td>{format(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
