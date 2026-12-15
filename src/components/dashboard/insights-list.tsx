import type { Insight } from "@/modules/analytics/insights";

export function InsightsList({ insights }: { insights: readonly Insight[] }) {
  return (
    <section aria-labelledby="insights-heading">
      <h2 id="insights-heading" className="mb-3 text-sm font-semibold">
        What stands out
      </h2>
      <ul className="space-y-3 text-[0.95rem] leading-relaxed">
        {insights.map((insight) => (
          <li key={insight.id} className="border-l-2 border-verified pl-3">
            {insight.text}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">Computed from the data, not written by a model.</p>
    </section>
  );
}
