import { sql } from "drizzle-orm";
import { expect, test } from "vitest";

import { ScopeEscapedError, withGovernedReadTx } from "@/server/db/client";
import { describeWithDb } from "../../../test/db";
import { OTHER_WORKSPACE_ID, TEST_WORKSPACE_ID } from "../../../test/workspaces";
import { AnalyticsInputError } from "../common";
import { MAX_RESULT_ROWS, runGovernedQuery } from "./run";

const rawRows = (workspaceId: string, query: string) =>
  withGovernedReadTx(workspaceId, 2000, async (tx) => Array.from(await tx.execute(sql.raw(query))));

describeWithDb("governed queries", () => {
  test("answers an aggregate over the workspace's data", async () => {
    const result = await runGovernedQuery("select status, count(*) as orders from orders group by status order by status");

    expect(result.columns).toEqual(["status", "orders"]);
    expect(result.rows.map((r) => r.status)).toEqual(["cancelled", "completed", "returned"]);
    expect(result.truncated).toBe(false);
  });

  test("caps the rows and says so", async () => {
    const result = await runGovernedQuery("select order_id from orders order by order_id");

    expect(result.rowCount).toBe(MAX_RESULT_ROWS);
    expect(result.truncated).toBe(true);
  });

  test("returns dates as plain strings", async () => {
    const result = await runGovernedQuery("select min(order_date) as first_day from orders");

    expect(result.rows[0].first_day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("a hand-written workspace filter cannot reach another workspace", async () => {
    const result = await runGovernedQuery(`select count(*) as n from orders where workspace_id = '${OTHER_WORKSPACE_ID}'`);

    expect(Number(result.rows[0].n)).toBe(0);
  });

  test("passes validator rejections back as input errors", async () => {
    await expect(runGovernedQuery('select * from "user"')).rejects.toThrow(AnalyticsInputError);
  });

  test("reports bad column names without a stack trace", async () => {
    await expect(runGovernedQuery("select nope from orders")).rejects.toThrow(/could not run the query/);
  });

  test("stops a runaway query", async () => {
    await expect(
      runGovernedQuery("select count(*) from generate_series(1, 100000000) a"),
    ).rejects.toThrow(/longer than 5 seconds/);
  }, 15_000);

  test("every query is scoped to the current workspace, not the one named in the SQL", async () => {
    const result = await runGovernedQuery("select count(distinct workspace_id) as workspaces from orders");

    expect(Number(result.rows[0].workspaces)).toBe(1);
  });
});

describeWithDb("governed queries, if the validator were bypassed", () => {
  test("the transaction is read-only", async () => {
    await expect(rawRows(TEST_WORKSPACE_ID, "delete from orders")).rejects.toThrow();
    await expect(rawRows(TEST_WORKSPACE_ID, "insert into customers (workspace_id, customer_id, name, city, signup_date) values (gen_random_uuid(), 1, 'x', 'y', '2020-01-01')")).rejects.toThrow();
  });

  test.each(["user", "session", "account", "api_keys", "audit_log", "rate_limits", "import_files", "organization"])(
    "the query role cannot read %s",
    async (table) => {
      await expect(rawRows(TEST_WORKSPACE_ID, `select * from "${table}" limit 1`)).rejects.toThrow();
    },
  );

  test("a query that switches the workspace setting is rolled back", async () => {
    await expect(
      rawRows(TEST_WORKSPACE_ID, `select set_config('app.workspace_id', '${OTHER_WORKSPACE_ID}', true)`),
    ).rejects.toThrow(ScopeEscapedError);
  });
});
