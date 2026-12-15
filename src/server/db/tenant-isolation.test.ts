/**
 * Proves tenant isolation is enforced by the database itself (row-level security),
 * not just by application code remembering to add a WHERE clause.
 */
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, test } from "vitest";

import { salesSummary, topCustomers } from "@/modules/analytics";
import type { CleanTables } from "@/modules/ingestion/clean";
import { replaceWorkspaceData } from "@/modules/ingestion/seed";

import { OTHER_WORKSPACE_ID, TEST_WORKSPACE_ID } from "../../test/workspaces";
import { closeDb, getDb, isRowLevelSecurityEnforced, runWithWorkspace, withWorkspaceTx } from "./client";
import { customers } from "./schema";

const TINY: CleanTables = {
  customers: [{ id: 1, name: "Only Customer", email: null, city: "Pune", signupDate: "2026-01-01" }],
  products: [{ id: 1, name: "Widget", category: "Misc", price: 10 }],
  orders: [{ id: 1, customerId: 1, orderDate: "2026-01-02", status: "completed" }],
  orderItems: [{ id: 1, orderId: 1, productId: 1, quantity: 2, unitPrice: 10 }],
};
const EMPTY: CleanTables = { customers: [], products: [], orders: [], orderItems: [] };

describe.skipIf(!process.env.DATABASE_URL)("tenant isolation", () => {
  afterAll(async () => {
    await replaceWorkspaceData(OTHER_WORKSPACE_ID, EMPTY);
    await closeDb();
  });

  test("the app role cannot bypass row-level security", async () => {
    expect(await isRowLevelSecurityEnforced()).toBe(true);
  });

  test("a query with no workspace returns no tenant rows", async () => {
    const summary = await salesSummary({}, getDb());

    expect(summary.orders).toBe(0);
    expect(summary.revenue).toBe(0);
  });

  test("each workspace sees only its own data", async () => {
    await replaceWorkspaceData(OTHER_WORKSPACE_ID, TINY);

    const mine = await runWithWorkspace(TEST_WORKSPACE_ID, () => salesSummary());
    const theirs = await runWithWorkspace(OTHER_WORKSPACE_ID, () => salesSummary());

    expect(theirs).toMatchObject({ orders: 1, revenue: 20, unitsSold: 2, purchasingCustomers: 1 });
    expect(mine.orders).toBeGreaterThan(1000);
    expect(await runWithWorkspace(OTHER_WORKSPACE_ID, () => topCustomers(5))).toHaveLength(1);
  });

  test("replacing one workspace's data leaves another untouched", async () => {
    const before = await runWithWorkspace(TEST_WORKSPACE_ID, () => salesSummary());

    await replaceWorkspaceData(OTHER_WORKSPACE_ID, EMPTY);

    expect(await runWithWorkspace(TEST_WORKSPACE_ID, () => salesSummary())).toEqual(before);
  });

  test("concurrent requests for different workspaces never mix", async () => {
    await replaceWorkspaceData(OTHER_WORKSPACE_ID, TINY);

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        runWithWorkspace(i % 2 ? OTHER_WORKSPACE_ID : TEST_WORKSPACE_ID, async () => (await salesSummary()).orders),
      ),
    );

    expect(results.filter((_, i) => i % 2).every((orders) => orders === 1)).toBe(true);
    expect(results.filter((_, i) => !(i % 2)).every((orders) => orders > 1000)).toBe(true);
  });

  test("a workspace cannot write rows that belong to another", async () => {
    const write = withWorkspaceTx(TEST_WORKSPACE_ID, (tx) =>
      tx.insert(customers).values({
        workspaceId: OTHER_WORKSPACE_ID,
        id: 999,
        name: "Smuggled",
        city: "Nowhere",
        signupDate: "2026-01-01",
      }),
    );

    await expect(write).rejects.toThrow();
  });

  test("the workspace id is validated before it is used", () => {
    expect(() => runWithWorkspace("not-a-uuid'; drop table orders; --", async () => 1)).toThrow(/UUID/);
  });

  test("the workspace setting never leaks onto a pooled connection", async () => {
    const read = sql`select current_setting('app.workspace_id', true) as ws`;

    const inside = await runWithWorkspace(TEST_WORKSPACE_ID, () => getDb().execute(read));
    const afterwards = await Promise.all(Array.from({ length: 10 }, () => getDb().execute(read)));

    expect(inside).toEqual([{ ws: TEST_WORKSPACE_ID }]);
    expect(afterwards.every((rows) => rows[0].ws === "" || rows[0].ws === null)).toBe(true);
  });
});
