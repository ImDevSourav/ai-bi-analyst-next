import { formatMoney, formatMonth, formatSignedPct } from "@/lib/format";
import type { RevenueChangeExplanation } from "@/modules/analytics/diagnostics";

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const HEADLINE_VERB = { declined: "fell", increased: "rose", "was flat": "held flat" } as const;

function ImpactBar({ impact, scale }: { impact: number; scale: number }) {
  const width = scale > 0 ? (Math.abs(impact) / scale) * 50 : 0; // each side of the zero line is 50%
  const negative = impact < 0;
  return (
    <div className="relative h-2.5 w-full rounded-sm bg-rule/50" aria-hidden>
      <div className="absolute inset-y-0 left-1/2 w-px bg-muted/60" />
      <div
        className={`absolute inset-y-0 rounded-sm ${negative ? "bg-loss" : "bg-gain"}`}
        style={negative ? { right: "50%", width: `${width}%` } : { left: "50%", width: `${width}%` }}
      />
    </div>
  );
}

/** The one finding worth reading first: what moved revenue last month, and by how much. */
export function RevenueStory({ change }: { change: RevenueChangeExplanation }) {
  const drivers = change.drivers.slice(0, 4);
  const scale = Math.max(...drivers.map((d) => Math.abs(d.impact)), 0);
  const { current, previous } = change.customers;
  const pct = change.revenueChangePct === null ? "" : `${Math.abs(change.revenueChangePct).toFixed(1)}% `;

  return (
    <section aria-labelledby="story-heading">
      <h1 id="story-heading" className="max-w-3xl text-4xl leading-[1.08] font-semibold tracking-tight md:text-5xl">
        Revenue {HEADLINE_VERB[change.direction]} {pct}in {formatMonth(change.month)}
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-muted">
        {formatMoney(change.revenue)} against {formatMoney(change.previousRevenue)} in {formatMonth(change.previousMonth)} (
        {formatSignedPct(change.revenueChangePct)}).
      </p>

      <h2 className="mt-8 text-sm font-semibold">What moved it</h2>
      <ul className="mt-3 max-w-3xl divide-y divide-rule border-y border-rule">
        {drivers.map((d) => (
          <li key={d.factor} className="grid gap-x-6 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)_7rem] md:items-center">
            <span className="text-sm">
              <span className="font-semibold">{sentenceCase(d.factor)}</span>
              <span className="block text-muted">{d.detail}</span>
            </span>
            <ImpactBar impact={d.impact} scale={scale} />
            <span className={`text-sm font-semibold md:text-right ${d.impact < 0 ? "text-loss" : "text-gain"}`}>
              {d.impact > 0 ? "+" : ""}
              {formatMoney(d.impact)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-3xl text-sm text-muted">
        {current.activeCustomers} customers ordered, against {previous.activeCustomers} the month before, and{" "}
        {current.cancelReturnRatePct}% of orders were cancelled or returned (before: {previous.cancelReturnRatePct}%).
      </p>
    </section>
  );
}
