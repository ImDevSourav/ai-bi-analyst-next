import path from "node:path";

import { describe, expect, test } from "vitest";

import golden from "../analytics/__fixtures__/golden.json";
import { camelize } from "../../test/parity";
import {
  cleanAll,
  cleanCustomers,
  cleanOrderItems,
  cleanOrders,
  cleanProducts,
  median,
  parseIsoDate,
  parseNumber,
  roundTo,
} from "./clean";
import { readRawTables } from "./seed";

const SEED_DIR = path.resolve("data", "seed");

describe("parity with the Python cleaning pipeline", () => {
  const { clean, report } = cleanAll(readRawTables(SEED_DIR));
  const expected = golden.quality_report;

  test("applies exactly the same fixes", () => {
    expect(report.fixes).toEqual(expected.fixes);
  });

  test("keeps the same number of rows per table", () => {
    expect(report.rowsOut).toEqual(expected.rows_out);
    expect(report.rowsIn).toEqual(expected.rows_in);
  });

  test("never produces orphaned references", () => {
    const customerIds = new Set(clean.customers.map((c) => c.id));
    const orderIds = new Set(clean.orders.map((o) => o.id));
    const productIds = new Set(clean.products.map((p) => p.id));

    expect(clean.orders.every((o) => customerIds.has(o.customerId))).toBe(true);
    expect(clean.orderItems.every((i) => orderIds.has(i.orderId) && productIds.has(i.productId))).toBe(true);
    expect(clean.orderItems.every((i) => i.quantity > 0)).toBe(true);
  });

  test("fixture keys are what the camelizer expects", () => {
    expect(camelize({ rows_out: { order_items: 1 } })).toEqual({ rowsOut: { orderItems: 1 } });
  });
});

describe("parsing helpers", () => {
  test.each([
    ["12", 12],
    [" 3.50 ", 3.5],
    ["-1e2", -100],
    ["", null],
    ["NaN", null],
    ["abc", null],
    [undefined, null],
  ])("parseNumber(%j) -> %j", (input, expected) => {
    expect(parseNumber(input)).toBe(expected);
  });

  test.each([
    ["2026-02-28", "2026-02-28"],
    ["2026-02-30", null],
    ["2026-13-01", null],
    ["28/02/2026", null],
    ["", null],
  ])("parseIsoDate(%j) -> %j", (input, expected) => {
    expect(parseIsoDate(input)).toBe(expected);
  });

  test("median handles odd, even and empty input", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  test("roundTo never returns negative zero", () => {
    expect(Object.is(roundTo(-0.001, 2), 0)).toBe(true);
  });
});

describe("cleaning rules", () => {
  test("customers: trims, lowercases email, fills city, drops bad dates and duplicates", () => {
    const { rows, fixes } = cleanCustomers([
      { customer_id: "1", name: " Ann ", email: " ANN@X.COM ", city: "", signup_date: "2025-01-02" },
      { customer_id: "1", name: " Ann ", email: " ANN@X.COM ", city: "", signup_date: "2025-01-02" },
      { customer_id: "2", name: "Bob", email: "", city: "Pune", signup_date: "not-a-date" },
    ]);

    expect(rows).toEqual([
      { id: 1, name: "Ann", email: "ann@x.com", city: "Unknown", signupDate: "2025-01-02" },
    ]);
    expect(fixes).toEqual({
      customers_duplicate_rows: 1,
      customers_missing_city: 1,
      customers_bad_signup_date: 1,
    });
  });

  test("products: fills a missing price with the category median", () => {
    const { rows } = cleanProducts([
      { product_id: "1", name: "A", category: "Books", price: "10" },
      { product_id: "2", name: "B", category: "Books", price: "20" },
      { product_id: "3", name: "C", category: "Books", price: "" },
      { product_id: "4", name: "D", category: "", price: "" },
    ]);

    expect(rows.map((r) => [r.id, r.price])).toEqual([[1, 10], [2, 20], [3, 15]]);
  });

  test("orders: drops bad status, bad date and unknown customers, lower-casing status", () => {
    const { rows, fixes } = cleanOrders(
      [
        { order_id: "1", customer_id: "1", order_date: "2026-01-01", status: " Completed " },
        { order_id: "2", customer_id: "1", order_date: "2026-01-02", status: "weird" },
        { order_id: "3", customer_id: "1", order_date: "bad", status: "completed" },
        { order_id: "4", customer_id: "99", order_date: "2026-01-04", status: "returned" },
      ],
      new Set([1]),
    );

    expect(rows).toEqual([{ id: 1, customerId: 1, orderDate: "2026-01-01", status: "completed" }]);
    expect(fixes).toEqual({
      orders_bad_date: 1,
      orders_bad_status: 1,
      orders_unknown_customer: 1,
    });
  });

  test("order items: drops bad quantities and unknown ids, fills missing unit price", () => {
    const { rows, fixes } = cleanOrderItems(
      [
        { order_item_id: "1", order_id: "1", product_id: "5", quantity: "2", unit_price: "" },
        { order_item_id: "2", order_id: "1", product_id: "5", quantity: "0", unit_price: "9" },
        { order_item_id: "3", order_id: "1", product_id: "77", quantity: "1", unit_price: "9" },
        { order_item_id: "4", order_id: "88", product_id: "5", quantity: "1", unit_price: "9" },
      ],
      new Set([1]),
      new Map([[5, 12.5]]),
    );

    expect(rows).toEqual([{ id: 1, orderId: 1, productId: 5, quantity: 2, unitPrice: 12.5 }]);
    expect(fixes).toEqual({
      items_bad_quantity: 1,
      items_unknown_product: 1,
      items_unknown_order: 1,
      items_missing_unit_price: 1,
    });
  });
});
