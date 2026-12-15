import { Lightbulb } from "lucide-react";

import type { Insight } from "@/modules/analytics/insights";

import { Card } from "../ui/card";

export function InsightsList({ insights }: { insights: readonly Insight[] }) {
  return (
    <Card as="section">
      <h2 id="insights-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Lightbulb size={15} className="text-verified" aria-hidden />
        What stands out
      </h2>
      <ul aria-labelledby="insights-heading" className="space-y-2 text-[0.95rem] leading-relaxed">
        {insights.map((insight) => (
          <li key={insight.id} className="rounded-lg border-l-2 border-verified bg-verified-soft/40 px-3 py-2 transition-colors hover:bg-verified-soft/80">
            {insight.text}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted">Computed from the data, not written by a model.</p>
    </Card>
  );
}
