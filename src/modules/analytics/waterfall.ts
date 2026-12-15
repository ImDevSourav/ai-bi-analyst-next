import { getDb } from "@/server/db/client";

import { AnalyticsInputError, checkMonth, round2, type Database } from "./common";
import { latestCompleteMonth, previousMonth, revenueBy } from "./diagnostics";

export interface WaterfallStep {
  readonly label: string;
  /** For a total, the revenue itself; for a change, the signed difference. */
  readonly value: number;
  readonly kind: "total" | "change";
}

export interface RevenueWaterfall {
  readonly month: string;
  readonly previousMonth: string;
  readonly steps: WaterfallStep[];
}

const SHOWN_CATEGORIES = 5;
const OTHER_LABEL = "Other categories";

/**
 * Revenue bridge from last month to this month, one step per category that moved most.
 * Every category is accounted for (the rest are grouped), so the steps always add up exactly.
 */
export async function revenueWaterfall(
  requestedMonth?: string,
  db: Database = getDb(),
): Promise<RevenueWaterfall> {
  const month = requestedMonth ? checkMonth(requestedMonth) : await latestCompleteMonth(db);
  const previous = previousMonth(month);
  const [current, before] = await Promise.all([revenueBy("category", month, db), revenueBy("category", previous, db)]);

  const total = (m: ReadonlyMap<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  const startTotal = round2(total(before));
  const endTotal = round2(total(current));
  if (endTotal === 0) throw new AnalyticsInputError(`no completed orders in ${month}`);

  const names = new Set([...current.keys(), ...before.keys()]);
  const changes = [...names]
    .map((label) => ({ label, change: round2((current.get(label) ?? 0) - (before.get(label) ?? 0)) }))
    .filter((c) => c.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.label.localeCompare(b.label));

  const shown = changes.slice(0, SHOWN_CATEGORIES);
  // The remainder is computed from the totals, so rounding can never break the bridge.
  const other = round2(endTotal - startTotal - shown.reduce((sum, c) => sum + c.change, 0));

  return {
    month,
    previousMonth: previous,
    steps: [
      { label: previous, value: startTotal, kind: "total" },
      ...shown.map((c) => ({ label: c.label, value: c.change, kind: "change" as const })),
      ...(other !== 0 ? [{ label: OTHER_LABEL, value: other, kind: "change" as const }] : []),
      { label: month, value: endTotal, kind: "total" },
    ],
  };
}
