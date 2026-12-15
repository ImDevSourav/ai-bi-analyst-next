import type { QualityReport } from "./clean";

const LABELS: Record<string, string> = {
  customers_duplicate_rows: "exact duplicate customer rows removed",
  customers_duplicate_ids: "customers with a repeated ID removed (first kept)",
  customers_missing_city: "customers without a city set to Unknown",
  customers_bad_signup_date: "customers with an unreadable signup date removed",
  products_duplicate_rows: "exact duplicate product rows removed",
  products_duplicate_ids: "products with a repeated ID removed (first kept)",
  products_missing_price: "products without a price given their category's median price",
  orders_duplicate_rows: "exact duplicate order rows removed",
  orders_duplicate_ids: "orders with a repeated ID removed (first kept)",
  orders_bad_date: "orders with an unreadable date removed",
  orders_bad_status: "orders whose status is not completed, cancelled or returned removed",
  orders_unknown_customer: "orders for a customer that is not in the customers file removed",
  items_duplicate_rows: "exact duplicate order lines removed",
  items_duplicate_ids: "order lines with a repeated ID removed (first kept)",
  items_bad_quantity: "order lines with a missing or non-positive quantity removed",
  items_unknown_product: "order lines for a product that is not in the products file removed",
  items_unknown_order: "order lines for an order that was removed or is missing",
  items_missing_unit_price: "order lines without a unit price given the product's list price",
};

export interface FixLine {
  readonly key: string;
  readonly count: number;
  readonly text: string;
}

/** The report's fixes as sentences a person can read, largest first. */
export function describeFixes(report: QualityReport): FixLine[] {
  return Object.entries(report.fixes)
    .map(([key, count]) => ({ key, count, text: LABELS[key] ?? key.replaceAll("_", " ") }))
    .sort((a, b) => b.count - a.count);
}
