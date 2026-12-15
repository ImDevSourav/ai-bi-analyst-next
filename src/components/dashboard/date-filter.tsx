import Link from "next/link";

import type { DateRange } from "@/modules/analytics/common";

interface Props {
  range: DateRange;
  bounds: { start: string; end: string };
}

const MS_PER_DAY = 86_400_000;
const daysBefore = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) - days * MS_PER_DAY).toISOString().slice(0, 10);

/** Quick ranges end at the latest date in the data, so they are never empty. */
function presets(bounds: Props["bounds"]) {
  const clamp = (start: string) => (start < bounds.start ? bounds.start : start);
  return [
    { label: "Last 30 days", start: clamp(daysBefore(bounds.end, 29)), end: bounds.end },
    { label: "Last 90 days", start: clamp(daysBefore(bounds.end, 89)), end: bounds.end },
    { label: "Last 12 months", start: clamp(daysBefore(bounds.end, 364)), end: bounds.end },
    { label: "All time", start: "", end: "" },
  ];
}

/** Presets are links and the custom range a plain GET form: the range lives in the URL, so views are shareable. */
export function DateFilter({ range, bounds }: Props) {
  const field = "rounded-lg border border-rule bg-surface px-2.5 py-1.5 text-sm";
  const active = (p: { start: string; end: string }) => (range.start ?? "") === p.start && (range.end ?? "") === p.end;
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Quick date ranges" className="flex flex-wrap gap-2">
        {presets(bounds).map((p) => (
          <Link
            key={p.label}
            href={p.start ? `/?start=${p.start}&end=${p.end}` : "/"}
            aria-current={active(p) ? "true" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
              active(p) ? "border-accent bg-accent text-paper" : "border-rule bg-surface hover:border-accent/50 hover:bg-accent-soft"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </div>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-muted">
          From
          <input type="date" name="start" defaultValue={range.start ?? ""} min={bounds.start} max={bounds.end} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          To
          <input type="date" name="end" defaultValue={range.end ?? ""} min={bounds.start} max={bounds.end} className={field} />
        </label>
        <button type="submit" className="rounded-lg bg-accent px-3.5 py-1.5 text-sm font-semibold text-paper transition-opacity hover:opacity-90">
          Apply
        </button>
        <p className="basis-full text-sm text-muted">
          Data runs from {bounds.start} to {bounds.end}. Revenue counts completed orders only.
        </p>
      </form>
    </div>
  );
}
