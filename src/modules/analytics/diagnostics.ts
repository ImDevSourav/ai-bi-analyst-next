/**
 * Multi-step revenue change analysis ("why did revenue decline last month?").
 *
 * 1. pick the month (default: latest complete month) and the month before it
 * 2. compare revenue, orders, AOV
 * 3. split the revenue change into an order-volume effect and an AOV effect
 *    (dR = dOrders * AOV_prev + Orders_cur * dAOV, which adds up exactly)
 * 4. find the categories and products that moved the most
 * 5. compare customer activity (active, new, returning) and cancellation rate
 * 6. rank the drivers by size
 */
import { sql } from "drizzle-orm";

import { formatCount, formatMoney } from "@/lib/format";
import { getDb } from "@/server/db/client";

import {
  AnalyticsInputError,
  checkMonth,
  pctChange,
  queryRows,
  queryScalar,
  round1,
  round2,
  type Database,
} from "./common";
import { salesSummary, type SalesSummary } from "./sales";
import { COMPLETED_ORDERS, DIMENSIONS, METRICS, type DimensionId } from "./semantic";

export interface Mover {
  label: string;
  revenue: number;
  previousRevenue: number;
  change: number;
  changePct: number | null;
}

export interface CustomerActivity {
  activeCustomers: number;
  newCustomers: number;
  returningCustomers: number;
  cancelReturnRatePct: number;
}

export interface Driver {
  factor: string;
  impact: number;
  detail: string;
}

export interface RevenueChangeExplanation {
  month: string;
  previousMonth: string;
  direction: "declined" | "increased" | "was flat";
  revenue: number;
  previousRevenue: number;
  revenueChange: number;
  revenueChangePct: number | null;
  orders: number;
  previousOrders: number;
  ordersChangePct: number | null;
  averageOrderValue: number;
  previousAverageOrderValue: number;
  aovChangePct: number | null;
  volumeEffect: number;
  aovEffect: number;
  categoryChanges: Mover[];
  biggestProductDeclines: Mover[];
  customers: { current: CustomerActivity; previous: CustomerActivity };
  drivers: Driver[];
  steps: string[];
}

const pad = (n: number) => String(n).padStart(2, "0");

export function monthBounds(month: string): { start: string; end: string } {
  const [year, mon] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${pad(lastDay)}` };
}

export function previousMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return mon === 1 ? `${year - 1}-12` : `${year}-${pad(mon - 1)}`;
}

export function addMonths(month: string, count: number): string {
  const [year, mon] = month.split("-").map(Number);
  const index = year * 12 + (mon - 1) + count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

export async function latestCompleteMonth(db: Database = getDb()): Promise<string> {
  const last = await queryScalar<string>(db, sql`SELECT max(order_date)::text FROM orders`);
  if (!last) throw new AnalyticsInputError("no orders in the database");
  const month = last.slice(0, 7);
  return last === monthBounds(month).end ? month : previousMonth(month);
}

export async function revenueBy(
  dimension: DimensionId,
  month: string,
  db: Database,
): Promise<Map<string, number>> {
  const { start, end } = monthBounds(month);
  const rows = await queryRows<{ k: string; revenue: string }>(
    db,
    sql`
      SELECT ${DIMENSIONS[dimension]} AS k, ${METRICS.revenue.expression}::text AS revenue
      FROM orders o
      JOIN order_items oi ON oi.order_id = o.order_id
      JOIN products p ON p.product_id = oi.product_id
      WHERE ${COMPLETED_ORDERS} AND o.order_date BETWEEN ${start}::date AND ${end}::date
      GROUP BY 1`,
  );
  return new Map(rows.map((r) => [r.k, Number(r.revenue)]));
}

async function customerActivity(month: string, db: Database): Promise<CustomerActivity> {
  const { start, end } = monthBounds(month);
  const [active] = await queryRows<{ active: number; new: number }>(
    db,
    sql`
      WITH firsts AS (
        SELECT o.customer_id, min(o.order_date) AS first_date
        FROM orders o WHERE ${COMPLETED_ORDERS} GROUP BY o.customer_id
      )
      SELECT count(DISTINCT o.customer_id)::int AS active,
             count(DISTINCT CASE WHEN f.first_date >= ${start}::date THEN o.customer_id END)::int AS new
      FROM orders o JOIN firsts f ON f.customer_id = o.customer_id
      WHERE ${COMPLETED_ORDERS} AND o.order_date BETWEEN ${start}::date AND ${end}::date`,
  );
  const [counts] = await queryRows<{ total: number; not_completed: number }>(
    db,
    sql`
      SELECT count(*)::int AS total,
             (count(*) FILTER (WHERE o.status != 'completed'))::int AS not_completed
      FROM orders o WHERE o.order_date BETWEEN ${start}::date AND ${end}::date`,
  );
  return {
    activeCustomers: active.active,
    newCustomers: active.new,
    returningCustomers: active.active - active.new,
    cancelReturnRatePct: counts.total ? round1((counts.not_completed / counts.total) * 100) : 0,
  };
}

function movers(
  current: ReadonlyMap<string, number>,
  previous: ReadonlyMap<string, number>,
  count: number,
): Mover[] {
  const keys = new Set([...current.keys(), ...previous.keys()]);
  return [...keys]
    .map((label) => {
      const cur = current.get(label) ?? 0;
      const prev = previous.get(label) ?? 0;
      return {
        label,
        revenue: round2(cur),
        previousRevenue: round2(prev),
        change: round2(cur - prev),
        changePct: pctChange(cur, prev),
      };
    })
    .sort((a, b) => a.change - b.change || a.label.localeCompare(b.label))
    .slice(0, count);
}

const describeChange = (
  what: string,
  from: number,
  to: number,
  format: (n: number) => string = formatCount,
) => `${what} went from ${format(from)} to ${format(to)} (${pctChange(to, from) ?? "n/a"}%)`;

function buildDrivers(
  cur: SalesSummary,
  prev: SalesSummary,
  categories: readonly Mover[],
  revenueDelta: number,
  volumeEffect: number,
  aovEffect: number,
): Driver[] {
  const drivers: Driver[] = [
    { factor: "order volume", impact: volumeEffect, detail: describeChange("orders", prev.orders, cur.orders) },
    {
      factor: "average order value",
      impact: aovEffect,
      detail: describeChange("AOV", prev.averageOrderValue, cur.averageOrderValue, formatMoney),
    },
  ];
  for (const c of categories.slice(0, 3)) {
    if (c.change !== 0 && c.change < 0 === revenueDelta < 0) {
      drivers.push({
        factor: `category: ${c.label}`,
        impact: c.change,
        detail: describeChange(`${c.label} revenue`, c.previousRevenue, c.revenue, formatMoney),
      });
    }
  }
  return drivers.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
}

export async function explainRevenueChange(
  requestedMonth?: string,
  db: Database = getDb(),
): Promise<RevenueChangeExplanation> {
  const month = requestedMonth ? checkMonth(requestedMonth) : await latestCompleteMonth(db);
  const previous = previousMonth(month);
  const firstMonth = await queryScalar<string>(
    db,
    sql`SELECT to_char(min(order_date), 'YYYY-MM') FROM orders`,
  );
  if (!firstMonth || previous < firstMonth) {
    throw new AnalyticsInputError(`no data before ${month} to compare against`);
  }

  const [monthRange, previousRange] = [monthBounds(month), monthBounds(previous)];
  const [cur, prev] = await Promise.all([
    salesSummary(monthRange, db),
    salesSummary(previousRange, db),
  ]);
  if (cur.orders === 0) throw new AnalyticsInputError(`no completed orders in ${month}`);

  const revenueDelta = round2(cur.revenue - prev.revenue);
  // unrounded AOV so the two effects add up exactly to the revenue change
  const aovCur = cur.revenue / cur.orders;
  const aovPrev = prev.orders ? prev.revenue / prev.orders : 0;
  const volumeEffect = round2((cur.orders - prev.orders) * aovPrev);
  const aovEffect = round2(cur.orders * (aovCur - aovPrev));

  const [catCur, catPrev, prodCur, prodPrev, actCur, actPrev] = await Promise.all([
    revenueBy("category", month, db),
    revenueBy("category", previous, db),
    revenueBy("product", month, db),
    revenueBy("product", previous, db),
    customerActivity(month, db),
    customerActivity(previous, db),
  ]);
  const categoryChanges = movers(catCur, catPrev, 8);

  return {
    month,
    previousMonth: previous,
    direction: revenueDelta < 0 ? "declined" : revenueDelta > 0 ? "increased" : "was flat",
    revenue: cur.revenue,
    previousRevenue: prev.revenue,
    revenueChange: revenueDelta,
    revenueChangePct: pctChange(cur.revenue, prev.revenue),
    orders: cur.orders,
    previousOrders: prev.orders,
    ordersChangePct: pctChange(cur.orders, prev.orders),
    averageOrderValue: cur.averageOrderValue,
    previousAverageOrderValue: prev.averageOrderValue,
    aovChangePct: pctChange(cur.averageOrderValue, prev.averageOrderValue),
    volumeEffect,
    aovEffect,
    categoryChanges,
    biggestProductDeclines: movers(prodCur, prodPrev, 5),
    customers: { current: actCur, previous: actPrev },
    drivers: buildDrivers(cur, prev, categoryChanges, revenueDelta, volumeEffect, aovEffect),
    steps: [
      "compared revenue, orders and AOV month over month",
      "decomposed revenue change into volume and AOV effects",
      "compared revenue by category and product",
      "compared active, new and returning customers and cancellation/return rate",
      "ranked drivers by revenue impact",
    ],
  };
}
