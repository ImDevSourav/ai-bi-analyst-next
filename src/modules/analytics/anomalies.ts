import { sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";

import { AnalyticsInputError, dataRange, queryRows, round2, type Database } from "./common";
import { COMPLETED_ORDERS, LINE_REVENUE } from "./semantic";

export interface DailyPoint {
  readonly date: string; // YYYY-MM-DD
  readonly value: number;
}

export interface Anomaly {
  readonly date: string;
  readonly value: number;
  /** The usual level for that weekday, from the weeks before it. */
  readonly expected: number;
  /** Robust z-score: how many "typical deviations" away from expected. */
  readonly score: number;
  readonly direction: "spike" | "drop";
}

export interface AnomalyOptions {
  readonly threshold?: number;
  /** How many earlier same-weekday values to compare against. */
  readonly weeks?: number;
  readonly minSamples?: number;
}

const DAYS_PER_WEEK = 7;
const DEFAULT_THRESHOLD = 3.5;
const DEFAULT_WEEKS = 8;
const DEFAULT_MIN_SAMPLES = 5;
/** Scales the median absolute deviation to a standard deviation for normal data. */
const MAD_TO_SIGMA = 1.4826;
/** A deviation below this share of the usual level is never news, even when the history was perfectly flat. */
const MIN_RELATIVE_SCALE = 0.05;
const MS_PER_DAY = 86_400_000;
export const MAX_WINDOW_DAYS = 90;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

/**
 * Compares each day with the same weekday in the preceding weeks (so a quiet Sunday is normal and a
 * quiet Wednesday is not). Uses the median and median absolute deviation, which one earlier outlier
 * cannot drag around. Only past days are used, so a result never changes when newer data arrives.
 * `series` must be one value per consecutive day (see `fillMissingDays`).
 */
export function detectAnomalies(series: readonly DailyPoint[], options: AnomalyOptions = {}): Anomaly[] {
  const { threshold = DEFAULT_THRESHOLD, weeks = DEFAULT_WEEKS, minSamples = DEFAULT_MIN_SAMPLES } = options;
  const found: Anomaly[] = [];

  for (let i = DAYS_PER_WEEK; i < series.length; i++) {
    const history: number[] = [];
    for (let back = 1; back <= weeks && i - back * DAYS_PER_WEEK >= 0; back++) {
      history.push(series[i - back * DAYS_PER_WEEK].value);
    }
    if (history.length < minSamples) continue;

    const expected = median(history);
    const mad = median(history.map((v) => Math.abs(v - expected)));
    const scale = Math.max(mad * MAD_TO_SIGMA, Math.abs(expected) * MIN_RELATIVE_SCALE, Number.EPSILON);
    const score = (series[i].value - expected) / scale;
    if (Math.abs(score) < threshold) continue;

    found.push({
      date: series[i].date,
      value: round2(series[i].value),
      expected: round2(expected),
      score: Math.round(score * 10) / 10,
      direction: score > 0 ? "spike" : "drop",
    });
  }
  return found;
}

/** Days with no orders are zero-revenue days, not missing ones. */
export function fillMissingDays(points: readonly DailyPoint[]): DailyPoint[] {
  if (points.length === 0) return [];
  const byDate = new Map(points.map((p) => [p.date, p.value]));
  const first = Date.parse(`${points[0].date}T00:00:00Z`);
  const last = Date.parse(`${points[points.length - 1].date}T00:00:00Z`);
  const filled: DailyPoint[] = [];
  for (let t = first; t <= last; t += MS_PER_DAY) {
    const date = new Date(t).toISOString().slice(0, 10);
    filled.push({ date, value: byDate.get(date) ?? 0 });
  }
  return filled;
}

export async function dailyRevenue(db: Database = getDb()): Promise<DailyPoint[]> {
  const rows = await queryRows<{ date: string; revenue: string }>(
    db,
    sql`
      SELECT to_char(o.order_date, 'YYYY-MM-DD') AS date, sum(${LINE_REVENUE})::text AS revenue
      FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
      WHERE ${COMPLETED_ORDERS}
      GROUP BY 1 ORDER BY 1`,
  );
  return fillMissingDays(rows.map((r) => ({ date: r.date, value: Number(r.revenue) })));
}

export interface RecentAnomalies {
  readonly window: { readonly start: string; readonly end: string };
  readonly anomalies: readonly Anomaly[];
  readonly method: string;
}

const METHOD =
  "Each day's revenue is compared with the same weekday over the previous 8 weeks (median and median absolute deviation). Days at least 3.5 typical deviations away are listed.";

/** Unusual days among the last `windowDays` days of data. */
export async function findRecentAnomalies(windowDays = 14, db: Database = getDb()): Promise<RecentAnomalies> {
  if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > MAX_WINDOW_DAYS) {
    throw new AnalyticsInputError(`windowDays must be between 1 and ${MAX_WINDOW_DAYS} days`);
  }
  const { end } = await dataRange(db);
  const start = new Date(Date.parse(`${end}T00:00:00Z`) - (windowDays - 1) * MS_PER_DAY).toISOString().slice(0, 10);
  const anomalies = detectAnomalies(await dailyRevenue(db)).filter((a) => a.date >= start && a.date <= end);
  return { window: { start, end }, anomalies, method: METHOD };
}
