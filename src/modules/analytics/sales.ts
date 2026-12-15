import { sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";

import {
  ORDER_DATE,
  dateFilter,
  queryRows,
  round1,
  round2,
  type Database,
  type DateRange,
} from "./common";
import { COMPLETED_ORDERS, METRICS } from "./semantic";

export interface SalesSummary {
  revenue: number;
  orders: number;
  averageOrderValue: number;
  unitsSold: number;
  purchasingCustomers: number;
  ordersByStatus: Record<string, number>;
  period: { start: string | null; end: string | null };
}

export interface MonthlyRevenue {
  month: string;
  revenue: number;
  orders: number;
  activeCustomers: number;
  averageOrderValue: number;
}

export interface CategoryRevenue {
  category: string;
  revenue: number;
  orders: number;
  unitsSold: number;
  sharePct: number;
}

export async function salesSummary(
  range: DateRange = {},
  db: Database = getDb(),
): Promise<SalesSummary> {
  const where = dateFilter(range, ORDER_DATE);
  const [totals] = await queryRows<{
    orders: number;
    revenue: string;
    units: number;
    customers: number;
  }>(
    db,
    sql`
      SELECT ${METRICS.orders.expression}::int AS orders,
             coalesce(${METRICS.revenue.expression}, 0)::text AS revenue,
             coalesce(${METRICS.unitsSold.expression}, 0)::int AS units,
             ${METRICS.activeCustomers.expression}::int AS customers
      FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
      WHERE ${COMPLETED_ORDERS} ${where}`,
  );
  const statuses = await queryRows<{ status: string; n: number }>(
    db,
    sql`SELECT o.status, count(*)::int AS n FROM orders o WHERE true ${where} GROUP BY o.status`,
  );

  const revenue = Number(totals.revenue);
  return {
    revenue: round2(revenue),
    orders: totals.orders,
    averageOrderValue: totals.orders ? round2(revenue / totals.orders) : 0,
    unitsSold: totals.units,
    purchasingCustomers: totals.customers,
    ordersByStatus: Object.fromEntries(statuses.map((s) => [s.status, s.n])),
    period: { start: range.start ?? null, end: range.end ?? null },
  };
}

export async function monthlyRevenue(
  range: DateRange = {},
  db: Database = getDb(),
): Promise<MonthlyRevenue[]> {
  const rows = await queryRows<{
    month: string;
    revenue: string;
    orders: number;
    active_customers: number;
  }>(
    db,
    sql`
      SELECT to_char(o.order_date, 'YYYY-MM') AS month,
             ${METRICS.revenue.expression}::text AS revenue,
             ${METRICS.orders.expression}::int AS orders,
             ${METRICS.activeCustomers.expression}::int AS active_customers
      FROM orders o JOIN order_items oi ON oi.order_id = o.order_id
      WHERE ${COMPLETED_ORDERS} ${dateFilter(range, ORDER_DATE)}
      GROUP BY 1 ORDER BY 1`,
  );
  return rows.map((r) => {
    const revenue = Number(r.revenue);
    return {
      month: r.month,
      revenue: round2(revenue),
      orders: r.orders,
      activeCustomers: r.active_customers,
      averageOrderValue: r.orders ? round2(revenue / r.orders) : 0,
    };
  });
}

export async function revenueByCategory(
  range: DateRange = {},
  db: Database = getDb(),
): Promise<CategoryRevenue[]> {
  const rows = await queryRows<{
    category: string;
    revenue: string;
    orders: number;
    units_sold: number;
  }>(
    db,
    sql`
      SELECT p.category,
             ${METRICS.revenue.expression}::text AS revenue,
             ${METRICS.orders.expression}::int AS orders,
             ${METRICS.unitsSold.expression}::int AS units_sold
      FROM orders o
      JOIN order_items oi ON oi.order_id = o.order_id
      JOIN products p ON p.product_id = oi.product_id
      WHERE ${COMPLETED_ORDERS} ${dateFilter(range, ORDER_DATE)}
      GROUP BY p.category
      ORDER BY sum(oi.quantity * oi.unit_price) DESC, p.category`,
  );
  const total = rows.reduce((acc, r) => acc + Number(r.revenue), 0) || 1;
  return rows.map((r) => ({
    category: r.category,
    revenue: round2(r.revenue),
    orders: r.orders,
    unitsSold: r.units_sold,
    sharePct: round1((Number(r.revenue) / total) * 100),
  }));
}
