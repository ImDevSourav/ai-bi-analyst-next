import { sql, type SQL } from "drizzle-orm";

/**
 * Semantic layer: every business metric is defined exactly once, here.
 * The dashboard, the agent tools and the API all compose their queries from
 * these definitions, so "revenue" can never mean two different things.
 *
 * Queries alias `orders` as `o`, `order_items` as `oi` and `products` as `p`.
 */
export interface MetricDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly unit: "currency" | "count";
  readonly expression: SQL;
}

export const METRICS = {
  revenue: {
    id: "revenue",
    label: "Revenue",
    description: "Sum of quantity x unit price over completed orders. Cancelled and returned orders are excluded.",
    unit: "currency",
    expression: sql.raw("sum(oi.quantity * oi.unit_price)"),
  },
  orders: {
    id: "orders",
    label: "Orders",
    description: "Number of distinct completed orders.",
    unit: "count",
    expression: sql.raw("count(DISTINCT o.order_id)"),
  },
  unitsSold: {
    id: "unitsSold",
    label: "Units sold",
    description: "Total quantity on completed orders.",
    unit: "count",
    expression: sql.raw("sum(oi.quantity)"),
  },
  activeCustomers: {
    id: "activeCustomers",
    label: "Active customers",
    description: "Distinct customers with at least one completed order.",
    unit: "count",
    expression: sql.raw("count(DISTINCT o.customer_id)"),
  },
} as const satisfies Record<string, MetricDefinition>;

/** Row-level filter that every revenue-style metric shares. */
export const COMPLETED_ORDERS: SQL = sql.raw("o.status = 'completed'");

/** Revenue of a single order line, used where a row-level value is needed. */
export const LINE_REVENUE: SQL = sql.raw("oi.quantity * oi.unit_price");

export const DIMENSIONS = {
  category: sql.raw("p.category"),
  product: sql.raw("p.name"),
} as const;

export type DimensionId = keyof typeof DIMENSIONS;
