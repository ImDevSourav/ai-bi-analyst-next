/**
 * Customer metrics.
 *
 * "Today" for recency is the last order date in the data, not the wall clock,
 * so results don't drift as time passes.
 */
import { sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";

import { LINE_REVENUE, COMPLETED_ORDERS } from "./semantic";
import { queryRows, queryScalar, round1, round2, type Database } from "./common";

export const DEFAULT_INACTIVE_DAYS = 90;

const PER_CUSTOMER = sql`
  SELECT c.customer_id, c.name, c.city,
         count(DISTINCT o.order_id)::int AS orders,
         coalesce(sum(${LINE_REVENUE}), 0) AS lifetime_revenue,
         min(o.order_date) AS first_order_date,
         max(o.order_date) AS last_order_date
  FROM customers c
  LEFT JOIN orders o ON o.customer_id = c.customer_id AND ${COMPLETED_ORDERS}
  LEFT JOIN order_items oi ON oi.order_id = o.order_id
  GROUP BY c.workspace_id, c.customer_id`;

export interface CustomerSummary {
  totalCustomers: number;
  customersWithPurchases: number;
  repeatCustomers: number;
  oneTimeCustomers: number;
  neverPurchased: number;
  repeatRatePct: number;
  inactiveCustomers: number;
  inactiveDaysThreshold: number;
  newCustomersLatestMonth: number;
  latestMonth: string;
  referenceDate: string;
}

export interface CustomerValue {
  customerId: number;
  name: string;
  city: string;
  orders: number;
  lifetimeRevenue: number;
  lastOrderDate: string | null;
}

export interface InactiveCustomer extends CustomerValue {
  daysSinceLastOrder: number | null;
}

export interface InactiveCustomers {
  inactiveCount: number;
  daysThreshold: number;
  referenceDate: string;
  customers: InactiveCustomer[];
}

export async function referenceDate(db: Database = getDb()): Promise<string> {
  const ref = await queryScalar<string>(db, sql`SELECT max(order_date)::text FROM orders`);
  if (!ref) throw new Error("no orders in the database; seed data first");
  return ref;
}

export async function customerSummary(
  inactiveDays = DEFAULT_INACTIVE_DAYS,
  db: Database = getDb(),
): Promise<CustomerSummary> {
  const ref = await referenceDate(db);
  const [row] = await queryRows<{
    total: number;
    purchased: number;
    repeat: number;
    one_time: number;
    never_purchased: number;
    inactive: number;
    new_latest_month: number;
  }>(
    db,
    sql`
      WITH pc AS (${PER_CUSTOMER})
      SELECT count(*)::int AS total,
             (count(*) FILTER (WHERE orders > 0))::int AS purchased,
             (count(*) FILTER (WHERE orders >= 2))::int AS repeat,
             (count(*) FILTER (WHERE orders = 1))::int AS one_time,
             (count(*) FILTER (WHERE orders = 0))::int AS never_purchased,
             (count(*) FILTER (
                WHERE last_order_date IS NULL OR (${ref}::date - last_order_date) > ${inactiveDays}
             ))::int AS inactive,
             (count(*) FILTER (
                WHERE to_char(first_order_date, 'YYYY-MM') = ${ref.slice(0, 7)}
             ))::int AS new_latest_month
      FROM pc`,
  );
  return {
    totalCustomers: row.total,
    customersWithPurchases: row.purchased,
    repeatCustomers: row.repeat,
    oneTimeCustomers: row.one_time,
    neverPurchased: row.never_purchased,
    repeatRatePct: row.purchased ? round1((row.repeat / row.purchased) * 100) : 0,
    inactiveCustomers: row.inactive,
    inactiveDaysThreshold: inactiveDays,
    newCustomersLatestMonth: row.new_latest_month,
    latestMonth: ref.slice(0, 7),
    referenceDate: ref,
  };
}

type CustomerRow = {
  customer_id: number;
  name: string;
  city: string;
  orders: number;
  lifetime_revenue: string;
  last_order_date: string | null;
  days_since_last_order?: number | null;
};

const toCustomer = (r: CustomerRow): CustomerValue => ({
  customerId: r.customer_id,
  name: r.name,
  city: r.city,
  orders: r.orders,
  lifetimeRevenue: round2(r.lifetime_revenue),
  lastOrderDate: r.last_order_date,
});

export async function inactiveCustomers(
  days = DEFAULT_INACTIVE_DAYS,
  limit = 10,
  db: Database = getDb(),
): Promise<InactiveCustomers> {
  const ref = await referenceDate(db);
  const isInactive = sql`last_order_date IS NULL OR (${ref}::date - last_order_date) > ${days}`;
  const count = await queryScalar<number>(
    db,
    sql`WITH pc AS (${PER_CUSTOMER}) SELECT count(*)::int FROM pc WHERE ${isInactive}`,
  );
  const rows = await queryRows<CustomerRow>(
    db,
    sql`
      WITH pc AS (${PER_CUSTOMER})
      SELECT customer_id, name, city, orders, lifetime_revenue,
             last_order_date::text AS last_order_date,
             (${ref}::date - last_order_date)::int AS days_since_last_order
      FROM pc WHERE ${isInactive}
      ORDER BY lifetime_revenue DESC, customer_id
      LIMIT ${limit}`,
  );
  return {
    inactiveCount: count ?? 0,
    daysThreshold: days,
    referenceDate: ref,
    customers: rows.map((r) => ({ ...toCustomer(r), daysSinceLastOrder: r.days_since_last_order ?? null })),
  };
}

export async function topCustomers(limit = 5, db: Database = getDb()): Promise<CustomerValue[]> {
  const rows = await queryRows<CustomerRow>(
    db,
    sql`
      WITH pc AS (${PER_CUSTOMER})
      SELECT customer_id, name, city, orders, lifetime_revenue,
             last_order_date::text AS last_order_date
      FROM pc WHERE orders > 0
      ORDER BY lifetime_revenue DESC, customer_id
      LIMIT ${limit}`,
  );
  return rows.map(toCustomer);
}
