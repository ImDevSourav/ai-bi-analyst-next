import { describe, expect, test } from "vitest";

import { MESSY_MAPPING } from "../../test/import-fixtures";
import { ENTITIES, applyMapping, suggestMapping, validateMapping } from "./mapping";
import { MESSY_FILES } from "../../test/import-fixtures";

describe("suggestMapping", () => {
  test("matches our own column names exactly", () => {
    const mapping = suggestMapping("orders", ["order_id", "customer_id", "order_date", "status"]);

    expect(mapping).toEqual({ order_id: "order_id", customer_id: "customer_id", order_date: "order_date", status: "status" });
  });

  test("recognises common aliases and ignores case and punctuation", () => {
    const mapping = suggestMapping("order_items", ["Line ID", "Order No", "SKU", "Qty", "Item Price"]);

    expect(mapping).toEqual({
      order_item_id: "Line ID",
      order_id: "Order No",
      product_id: "SKU",
      quantity: "Qty",
      unit_price: "Item Price",
    });
  });

  test("prefers the exact name over an alias and never uses a column twice", () => {
    const mapping = suggestMapping("customers", ["id", "customer_id", "name"]);

    expect(mapping.customer_id).toBe("customer_id");
    expect(Object.values(mapping).filter((v) => v === "id")).toHaveLength(0);
  });

  test("leaves a field unmapped when nothing fits", () => {
    expect(suggestMapping("customers", ["foo", "bar"]).customer_id).toBeNull();
  });
});

describe("suggestMapping on a realistic export", () => {
  test.each(ENTITIES)("finds every column of the messy %s file", (entity) => {
    const headers = MESSY_FILES[entity].split("\n")[0].split(",");

    expect(suggestMapping(entity, headers)).toEqual(MESSY_MAPPING[entity]);
  });
});

describe("validateMapping", () => {
  const headers = ["a", "b", "c", "d", "e"];

  test("accepts a complete mapping", () => {
    const complete = { customer_id: "a", name: "b", email: null, city: null, signup_date: "c" };

    expect(validateMapping("customers", complete, headers)).toEqual([]);
  });

  test("asks for every required field that is missing", () => {
    const problems = validateMapping("customers", { customer_id: "a" }, headers);

    expect(problems).toEqual([
      'Customers: choose a column for "Name"',
      'Customers: choose a column for "Signup date"',
    ]);
  });

  test("rejects a column the file does not have", () => {
    const problems = validateMapping("customers", { customer_id: "zzz", name: "b", signup_date: "c" }, headers);

    expect(problems).toEqual(['Customers: the file has no column "zzz"']);
  });

  test("rejects one column feeding two fields", () => {
    const problems = validateMapping("customers", { customer_id: "a", name: "a", signup_date: "c" }, headers);

    expect(problems[0]).toMatch(/"a" is used for both/);
  });
});

describe("applyMapping", () => {
  test("re-keys rows by field name and leaves unmapped fields undefined", () => {
    const rows = [{ "Cust No": "1", "Full Name": "Asha", Joined: "2025-01-10", Extra: "x" }];

    const [row] = applyMapping("customers", rows, { ...MESSY_MAPPING.customers, email: null, city: null });

    expect(row).toEqual({ customer_id: "1", name: "Asha", email: undefined, city: undefined, signup_date: "2025-01-10" });
  });
});
