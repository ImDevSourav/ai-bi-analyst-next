import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
} from "drizzle-orm/pg-core";

export const ORDER_STATUSES = ["completed", "cancelled", "returned"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const customers = pgTable("customers", {
  id: integer("customer_id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  city: text("city").notNull(),
  signupDate: date("signup_date", { mode: "string" }).notNull(),
});

export const products = pgTable("products", {
  id: integer("product_id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  price: numeric("price", { precision: 12, scale: 2 }).notNull(),
});

export const orders = pgTable(
  "orders",
  {
    id: integer("order_id").primaryKey(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id),
    orderDate: date("order_date", { mode: "string" }).notNull(),
    status: text("status").notNull(),
  },
  (t) => [
    index("idx_orders_date").on(t.orderDate),
    index("idx_orders_customer").on(t.customerId),
    check(
      "orders_status_check",
      sql`${t.status} in ('completed', 'cancelled', 'returned')`,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: integer("order_item_id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
  },
  (t) => [
    index("idx_items_order").on(t.orderId),
    index("idx_items_product").on(t.productId),
    check("order_items_quantity_check", sql`${t.quantity} > 0`),
  ],
);
