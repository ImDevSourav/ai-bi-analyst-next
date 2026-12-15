import { findRecentAnomalies, hasData, pctChange, revenueByCategory, salesSummary, type Anomaly, type CategoryRevenue } from "@/modules/analytics";
import { getDb } from "@/server/db/client";

const PERIOD_DAYS = 7;
const MS_PER_DAY = 86_400_000;
const TOP_CATEGORIES = 3;
const dayBefore = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) - days * MS_PER_DAY).toISOString().slice(0, 10);

export interface DigestMetric {
  readonly current: number;
  readonly previous: number;
  /** Null when the previous period had none to compare with. */
  readonly changePct: number | null;
}

export interface Digest {
  readonly period: { readonly start: string; readonly end: string };
  readonly previous: { readonly start: string; readonly end: string };
  readonly revenue: DigestMetric;
  readonly orders: DigestMetric;
  readonly topCategories: readonly CategoryRevenue[];
  readonly anomalies: readonly Anomaly[];
}

const metric = (current: number, previous: number): DigestMetric => ({ current, previous, changePct: pctChange(current, previous) });

/** Last 7 days of data against the 7 before, plus unusual days. Null for a workspace with no orders. */
export async function buildDigest(): Promise<Digest | null> {
  const db = getDb();
  if (!(await hasData(db))) return null;

  const { window, anomalies } = await findRecentAnomalies(PERIOD_DAYS, db);
  const period = { start: window.start, end: window.end };
  const previous = { start: dayBefore(window.start, PERIOD_DAYS), end: dayBefore(window.start, 1) };
  const [now, before, categories] = await Promise.all([salesSummary(period, db), salesSummary(previous, db), revenueByCategory(period, db)]);

  return {
    period,
    previous,
    revenue: metric(now.revenue, before.revenue),
    orders: metric(now.orders, before.orders),
    topCategories: categories.slice(0, TOP_CATEGORIES),
    anomalies,
  };
}

const number = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (value: number) => value.toLocaleString("en-US");

function change(m: DigestMetric): string {
  if (m.changePct === null) return "no earlier week to compare with";
  const direction = m.changePct >= 0 ? "up" : "down";
  return `${direction} ${Math.abs(m.changePct)}% on the previous 7 days`;
}

export function digestText(d: Digest): string {
  const lines = [
    `Weekly business digest: ${d.period.start} to ${d.period.end}`,
    "",
    `Revenue: ${number(d.revenue.current)} (${change(d.revenue)}, was ${number(d.revenue.previous)})`,
    `Orders: ${count(d.orders.current)} (${change(d.orders)}, was ${count(d.orders.previous)})`,
  ];
  if (d.topCategories.length > 0) {
    lines.push("", "Top categories by revenue:", ...d.topCategories.map((c) => `- ${c.category}: ${number(c.revenue)}`));
  }
  lines.push("", d.anomalies.length > 0 ? "Unusual days:" : "No unusual days this week.");
  for (const a of d.anomalies) {
    lines.push(`- ${a.date}: revenue ${number(a.value)} against about ${number(a.expected)} for that weekday (${a.direction})`);
  }
  return lines.join("\n");
}

const escapeHtml = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** The text digest, escaped and laid out as paragraphs and lists, since values come from imported data. */
export function digestHtml(d: Digest): string {
  const blocks = digestText(d).split("\n\n");
  return blocks
    .map((block) => {
      const rows = block.split("\n");
      const items = rows.filter((r) => r.startsWith("- "));
      const heading = rows.filter((r) => !r.startsWith("- ")).map(escapeHtml).join("<br>");
      const list = items.length > 0 ? `<ul>${items.map((r) => `<li>${escapeHtml(r.slice(2))}</li>`).join("")}</ul>` : "";
      return `<p>${heading}</p>${list}`;
    })
    .join("");
}

export const digestSubject = (d: Digest): string => `Weekly digest: revenue ${number(d.revenue.current)} (${change(d.revenue)})`;
