/**
 * Keyword-based intent router used when the LLM is off or failing.
 *
 * Covers the common questions. Order of the rules matters: more specific
 * intents first ("revenue by category" before plain "revenue").
 */
export interface PlannedCall {
  readonly name: string;
  readonly args: Record<string, unknown>;
}

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
] as const;

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 50;
const MAX_CHART_LIMIT = 20;
const MIN_ANOMALY_DAYS = 7;
const MAX_ANOMALY_DAYS = 90;

const WRITE_VERBS = "delete|drop|truncate|update|insert|alter|remove";
const DATA_NOUNS = "rows?|records?|orders?|customers?|products?|tables?|data|database|items?|prices?|entries|everything|all";

/**
 * Requests to change or delete data are refused before any analysis happens.
 * A write verb only counts as a request when it opens the sentence ("delete all
 * orders") or is followed by the data it would change. A bare "drop" must not
 * block an analysis question like "why did revenue drop last month?".
 */
export const BLOCKED = new RegExp(
  `^\\s*(?:please\\s+|can you\\s+|could you\\s+)?(?:${WRITE_VERBS})\\b` +
    `|\\b(?:${WRITE_VERBS})\\s+(?:\\w+\\s+){0,2}(?:${DATA_NOUNS})\\b`,
  "i",
);

function limitFrom(q: string, max = MAX_LIMIT): number {
  const match =
    /\b(?:top|best|bottom|worst|lowest|first)\s+(\d{1,2})\b/.exec(q) ??
    /\b(\d{1,2})\s+(?:products|customers)\b/.exec(q);
  return match ? Math.max(1, Math.min(Number(match[1]), max)) : DEFAULT_LIMIT;
}

function monthFrom(q: string): string | null {
  const iso = /\b(\d{4})-(\d{2})\b/.exec(q);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const named = new RegExp(`\\b(${MONTH_NAMES.join("|")})\\s+(\\d{4})\\b`).exec(q);
  if (!named) return null;
  const index = MONTH_NAMES.indexOf(named[1] as (typeof MONTH_NAMES)[number]) + 1;
  return `${named[2]}-${String(index).padStart(2, "0")}`;
}

function chartMetric(q: string): string {
  if (q.includes("categor")) return "revenue_by_category";
  if (q.includes("customer") && (q.includes("top") || q.includes("best"))) return "top_customers";
  if (q.includes("product")) return "top_products";
  if (q.includes("order value") || q.includes("aov")) return "average_order_value";
  if (q.includes("customer")) return "active_customers";
  if (q.includes("order")) return "monthly_orders";
  return "monthly_revenue";
}

const call = (name: string, args: Record<string, unknown> = {}): PlannedCall[] => [{ name, args }];

/** Tool calls to make for a question, or an empty list if it isn't supported. */
export function route(question: string): PlannedCall[] {
  const q = question.toLowerCase();

  if (/\b(chart|plot|graph|visuali[sz]e|visual)\b/.test(q)) {
    const chartType = (["pie", "bar", "line"] as const).filter((t) => q.includes(t)).at(-1);
    return call("generate_chart", {
      metric: chartMetric(q),
      limit: limitFrom(q, MAX_CHART_LIMIT),
      ...(chartType ? { chart_type: chartType } : {}),
    });
  }

  if (/\b(anomal\w*|unusual|abnormal|outliers?|spikes?|unexpected)\b/.test(q)) {
    const days = /(?:last|past)\s+(\d+)\s+days?/.exec(q);
    return call("find_anomalies", days ? { days: Math.min(Math.max(Number(days[1]), MIN_ANOMALY_DAYS), MAX_ANOMALY_DAYS) } : {});
  }

  if (/\b(forecast|forecasts|predict|prediction|projection|project|projected|outlook)\b|next (month|quarter)|going forward/.test(q)) {
    const months = /(?:next|coming)\s+(\d+)\s+months?/.exec(q);
    return call("forecast_revenue", months ? { months: Math.min(Number(months[1]), 6) } : {});
  }

  const asksAboutChange = /\b(why|decline|declined|drop|dropped|fall|fell|decrease|decreased|down|change|changed)\b/.test(q);
  if (asksAboutChange && /revenue|sales/.test(q)) {
    const month = monthFrom(q);
    return call("explain_revenue_change", month ? { month } : {});
  }

  if (q.includes("product") || q.includes("selling") || q.includes("item")) {
    if (/\b(low|lowest|worst|least|poor|under|bottom)/.test(q)) {
      return call("get_low_performing_products", { limit: limitFrom(q) });
    }
    const by = /selling|units|quantity|sold/.test(q) && !q.includes("revenue") ? "units" : "revenue";
    return call("get_top_products", { limit: limitFrom(q), by });
  }

  if (q.includes("customer")) {
    if (/inactive|not purchased|haven.?t (purchased|bought|ordered)|not bought|churn|lapsed|recently/.test(q)) {
      const days = /(\d{2,3})\s*days/.exec(q);
      return call("get_inactive_customers", days ? { days: Number(days[1]) } : {});
    }
    if (/\b(top|best|biggest|most valuable|highest)\b/.test(q)) {
      return call("get_top_customers", { limit: limitFrom(q) });
    }
    return call("get_customer_metrics");
  }

  if (q.includes("categor")) return call("get_revenue_by_category");
  if (/monthly|per month|by month|each month|trend|over time/.test(q)) return call("get_monthly_revenue");
  if (/revenue|sales|orders|order value|aov|kpi|how much|sold/.test(q)) return call("get_sales_metrics");
  return [];
}
