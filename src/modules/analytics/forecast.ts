import { getDb } from "@/server/db/client";

import { AnalyticsInputError, round2, type Database } from "./common";
import { addMonths, latestCompleteMonth } from "./diagnostics";
import { monthlyRevenue } from "./sales";

export interface ForecastPoint {
  readonly month: string;
  readonly value: number;
  readonly low: number;
  readonly high: number;
}

export interface HoltFit {
  readonly alpha: number;
  readonly beta: number;
  /** Standard deviation of the one-step-ahead errors. */
  readonly sigma: number;
  readonly forecast: readonly { value: number; low: number; high: number }[];
}

export const MIN_HISTORY_MONTHS = 6;
export const MAX_HORIZON_MONTHS = 6;
const BACKTEST_MONTHS = 3;
const GRID = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const Z_95 = 1.96;

function sumSquaredErrors(values: readonly number[], alpha: number, beta: number) {
  let level = values[0];
  let trend = values[1] - values[0];
  let sse = 0;
  for (let t = 1; t < values.length; t++) {
    const predicted = level + trend;
    sse += (values[t] - predicted) ** 2;
    const nextLevel = alpha * values[t] + (1 - alpha) * (level + trend);
    trend = beta * (nextLevel - level) + (1 - beta) * trend;
    level = nextLevel;
  }
  return { sse, level, trend };
}

/**
 * Holt's linear trend (double exponential smoothing) with the smoothing weights chosen by
 * grid search. With under two years of monthly data a seasonal model cannot be fitted,
 * so this follows level and trend only, with a 95% interval from the fit's own errors.
 */
export function holtLinear(values: readonly number[], horizon: number): HoltFit {
  if (values.length < MIN_HISTORY_MONTHS) {
    throw new AnalyticsInputError(`forecasting needs at least ${MIN_HISTORY_MONTHS} months of history`);
  }
  const candidates = GRID.flatMap((alpha) => GRID.map((beta) => ({ alpha, beta, ...sumSquaredErrors(values, alpha, beta) })));
  const best = candidates.reduce((a, b) => (b.sse < a.sse ? b : a));
  const sigma = Math.sqrt(best.sse / Math.max(1, values.length - 3));

  const forecast = Array.from({ length: horizon }, (_, i) => {
    const h = i + 1;
    const value = best.level + h * best.trend;
    // Variance of an h-step forecast for Holt's linear method (Hyndman et al.).
    let variance = 1;
    for (let j = 1; j < h; j++) variance += (best.alpha * (1 + j * best.beta)) ** 2;
    const margin = Z_95 * sigma * Math.sqrt(variance);
    return { value, low: value - margin, high: value + margin };
  });
  return { alpha: best.alpha, beta: best.beta, sigma, forecast };
}

/** Mean absolute percentage error when the last months are hidden and forecast. */
export function backtestMape(values: readonly number[], holdout = BACKTEST_MONTHS): number | null {
  if (values.length - holdout < MIN_HISTORY_MONTHS) return null;
  const train = values.slice(0, values.length - holdout);
  const actual = values.slice(-holdout);
  const predicted = holtLinear(train, holdout).forecast;
  const errors = actual.map((a, i) => (a === 0 ? 0 : Math.abs(a - predicted[i].value) / Math.abs(a)));
  return errors.reduce((a, b) => a + b, 0) / errors.length;
}

export interface RevenueForecast {
  readonly history: { month: string; value: number }[];
  readonly forecast: ForecastPoint[];
  readonly method: "holt-linear";
  readonly historyMonths: number;
  /** Typical miss, as a percentage, when the last three known months were forecast blind. */
  readonly backtestErrorPct: number | null;
  readonly note: string;
}

export async function forecastRevenue(horizon = 3, db: Database = getDb()): Promise<RevenueForecast> {
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > MAX_HORIZON_MONTHS) {
    throw new AnalyticsInputError(`horizon must be between 1 and ${MAX_HORIZON_MONTHS} months`);
  }
  const last = await latestCompleteMonth(db);
  // A partial month would drag the trend down, so only complete months are used.
  const history = (await monthlyRevenue({}, db)).filter((m) => m.month <= last).map((m) => ({ month: m.month, value: m.revenue }));
  const fit = holtLinear(history.map((h) => h.value), horizon);
  const mape = backtestMape(history.map((h) => h.value));

  return {
    history,
    forecast: fit.forecast.map((f, i) => ({
      month: addMonths(last, i + 1),
      value: round2(Math.max(0, f.value)),
      low: round2(Math.max(0, f.low)),
      high: round2(Math.max(0, f.high)),
    })),
    method: "holt-linear",
    historyMonths: history.length,
    backtestErrorPct: mape === null ? null : Math.round(mape * 1000) / 10,
    note: "A trend projection from past months. It does not know about promotions, seasons or stock.",
  };
}
