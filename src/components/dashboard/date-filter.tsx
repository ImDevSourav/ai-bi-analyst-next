import Link from "next/link";

import type { DateRange } from "@/modules/analytics/common";

interface Props {
  range: DateRange;
  bounds: { start: string; end: string };
}

/** A plain GET form: the range lives in the URL, so views are shareable and need no client JS. */
export function DateFilter({ range, bounds }: Props) {
  const filtered = Boolean(range.start || range.end);
  const field = "rounded border border-rule bg-surface px-2.5 py-1.5 text-sm";
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm text-muted">
        From
        <input type="date" name="start" defaultValue={range.start ?? ""} min={bounds.start} max={bounds.end} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        To
        <input type="date" name="end" defaultValue={range.end ?? ""} min={bounds.start} max={bounds.end} className={field} />
      </label>
      <button type="submit" className="rounded bg-accent px-3.5 py-1.5 text-sm font-semibold text-paper">
        Apply
      </button>
      {filtered && (
        <Link href="/" className="py-1.5 text-sm text-muted underline underline-offset-4 hover:text-ink">
          Show all dates
        </Link>
      )}
      <p className="basis-full text-sm text-muted">
        Data runs from {bounds.start} to {bounds.end}. Revenue counts completed orders only.
      </p>
    </form>
  );
}
