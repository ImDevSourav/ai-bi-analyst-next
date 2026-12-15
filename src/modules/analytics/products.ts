import { sql } from "drizzle-orm";

import { getDb } from "@/server/db/client";

import { ORDER_DATE, dateFilter, queryRows, round2, type Database, type DateRange } from "./common";
import { COMPLETED_ORDERS, LINE_REVENUE, METRICS } from "./semantic";

export interface ProductPerformance {
  productId: number;
  name: string;
  category: string;
  revenue: number;
  unitsSold: number;
}

type ProductRow = {
  product_id: number;
  name: string;
  category: string;
  revenue: string;
  units_sold: number;
};

const toProduct = (r: ProductRow): ProductPerformance => ({
  productId: r.product_id,
  name: r.name,
  category: r.category,
  revenue: round2(r.revenue),
  unitsSold: r.units_sold,
});

export type ProductRanking = "revenue" | "units";

export async function topProducts(
  limit = 5,
  by: ProductRanking = "revenue",
  range: DateRange = {},
  db: Database = getDb(),
): Promise<ProductPerformance[]> {
  const orderBy = by === "revenue" ? sql.raw("revenue") : sql.raw("units_sold");
  const rows = await queryRows<ProductRow>(
    db,
    sql`
      SELECT p.product_id, p.name, p.category,
             ${METRICS.revenue.expression} AS revenue,
             ${METRICS.unitsSold.expression}::int AS units_sold
      FROM orders o
      JOIN order_items oi ON oi.order_id = o.order_id
      JOIN products p ON p.product_id = oi.product_id
      WHERE ${COMPLETED_ORDERS} ${dateFilter(range, ORDER_DATE)}
      GROUP BY p.workspace_id, p.product_id
      ORDER BY ${orderBy} DESC, p.product_id
      LIMIT ${limit}`,
  );
  return rows.map(toProduct);
}

/** LEFT JOINs keep products with zero sales in the ranking. */
export async function lowPerformingProducts(
  limit = 5,
  range: DateRange = {},
  db: Database = getDb(),
): Promise<ProductPerformance[]> {
  const rows = await queryRows<ProductRow>(
    db,
    sql`
      SELECT p.product_id, p.name, p.category,
             coalesce(sum(CASE WHEN o.order_id IS NOT NULL THEN ${LINE_REVENUE} END), 0) AS revenue,
             coalesce(sum(CASE WHEN o.order_id IS NOT NULL THEN oi.quantity END), 0)::int AS units_sold
      FROM products p
      LEFT JOIN order_items oi ON oi.product_id = p.product_id
      LEFT JOIN orders o ON o.order_id = oi.order_id AND ${COMPLETED_ORDERS} ${dateFilter(range, ORDER_DATE)}
      GROUP BY p.workspace_id, p.product_id
      ORDER BY revenue ASC, p.product_id
      LIMIT ${limit}`,
  );
  return rows.map(toProduct);
}
