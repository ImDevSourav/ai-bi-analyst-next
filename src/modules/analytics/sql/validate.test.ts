import { describe, expect, test } from "vitest";

import { MAX_SQL_LENGTH, SqlRejectedError, validateReadOnlySql } from "./validate";

const accepted = [
  "select count(*) from orders",
  "SELECT category, round(sum(oi.quantity * oi.unit_price), 2) AS revenue FROM order_items oi JOIN products p ON p.product_id = oi.product_id GROUP BY category ORDER BY revenue DESC LIMIT 5;",
  "select date_trunc('month', order_date) m, count(*) from orders where status = 'completed' group by 1 order by 1",
  "with big as (select customer_id, count(*) n from orders group by customer_id) select * from big where n > 5",
  "select * from public.customers limit 3",
  "select extract(year from order_date) y, count(*) from orders group by 1",
  "select name from customers c where exists (select 1 from orders o where o.customer_id = c.customer_id)",
  "select product_id, rank() over (order by price desc) from products",
  "select city from customers union select category from products",
  "select count(*) from orders -- trailing comment",
];

const rejected: [string, string, RegExp][] = [
  ["two statements", "select 1; select 2", /semicolons/],
  ["a statement hidden after a comment", "select 1 -- x\n; drop table orders", /semicolons/],
  ["DROP", "drop table orders", /Only SELECT|not valid SQL/],
  ["DELETE", "delete from orders", /Only SELECT|not valid SQL/],
  ["UPDATE", "update orders set status = 'completed'", /Only SELECT|not valid SQL/],
  ["INSERT", "insert into customers (name) values ('x')", /Only SELECT|not valid SQL/],
  ["TRUNCATE", "truncate orders", /Only SELECT|not valid SQL/],
  ["ALTER", "alter table orders add column x int", /Only SELECT|not valid SQL/],
  ["GRANT", "grant all on orders to public", /Only SELECT|not valid SQL/],
  ["COPY", "copy orders to program 'cat'", /Only SELECT|not valid SQL/],
  ["SET", "set role postgres", /Only SELECT|not valid SQL/],
  ["EXPLAIN", "explain select 1", /Only SELECT|not valid SQL/],
  ["SELECT INTO", "select * into backup from orders", /not valid SQL/],
  ["a data-changing WITH", "with d as (delete from orders returning *) select * from d", /data-changing/],
  ["FOR UPDATE", "select * from orders for update", /Locking/],
  ["FOR UPDATE in a subquery", "select * from (select * from orders for update) o", /Locking/],
  ["the auth user table", 'select email from "user"', /Table "user" is not available/],
  ["sessions", "select token from session", /Table "session" is not available/],
  ["API keys", "select key_hash from api_keys", /Table "api_keys" is not available/],
  ["the audit log", "select * from audit_log", /not available/],
  ["a system catalog", "select * from pg_catalog.pg_tables", /Schema "pg_catalog"/],
  ["pg_ tables without a schema", "select * from pg_roles", /Table "pg_roles"/],
  ["information_schema", "select * from information_schema.columns", /Schema "information_schema"/],
  ["another schema", "select * from drizzle.__drizzle_migrations", /Schema "drizzle"/],
  ["a user table hidden in a join", 'select 1 from orders o join "user" u on true', /Table "user"/],
  ["a user table in a subquery", 'select (select count(*) from "user")', /Table "user"/],
  ["a user table in EXISTS", 'select 1 from orders where exists (select 1 from "user")', /Table "user"/],
  ["a CTE that shadows a real table", 'with "user" as (select 1 x) select * from "user"', /cannot be used as a WITH name/],
  ["a CTE shadowing an allowed table", "with orders as (select 1) select * from orders", /cannot be used as a WITH name/],
  ["a user table inside a window clause", 'select count(*) over (partition by (select 1 from "user")) from orders', /Table "user"/],
  ["pg_sleep", "select pg_sleep(30)", /"pg_sleep"/],
  ["set_config", "select set_config('app.workspace_id', '00000000-0000-4000-8000-000000000002', true)", /"set_config"/],
  ["current_setting", "select current_setting('app.workspace_id')", /"current_setting"/],
  ["file functions", "select pg_read_file('/etc/passwd')", /"pg_read_file"/],
  ["large objects", "select lo_import('/etc/passwd')", /"lo_import"/],
  ["a schema-qualified function", "select pg_catalog.pg_sleep(1)", /"pg_catalog.pg_sleep"/],
  ["a function in FROM", "select * from pg_ls_dir('.')", /"pg_ls_dir"/],
  ["dblink", "select * from dblink('host=x', 'select 1') as t(a int)", /not valid SQL/],
  ["dblink without a column list", "select * from dblink('host=x', 'select 1')", /"dblink"/],
  ["dollar quoting", "select $$; drop table orders; $$", /semicolons/],
  ["dollar quoting without a semicolon", "select $$x$$", /not valid SQL/],
  ["an empty query", "   ;  ", /empty/],
  ["an oversized query", `select ${"1,".repeat(MAX_SQL_LENGTH)}1`, /longer than/],
  ["recursive WITH", "with recursive r as (select 1 n union all select n+1 from r) select * from r", /not valid SQL/],
];

describe("validateReadOnlySql", () => {
  test.each(accepted)("accepts %s", (query) => {
    expect(() => validateReadOnlySql(query)).not.toThrow();
  });

  test("returns the text without the trailing semicolon", () => {
    expect(validateReadOnlySql("  select 1  ;  ")).toBe("select 1");
  });

  test.each(rejected)("rejects %s", (_name, query, reason) => {
    expect(() => validateReadOnlySql(query)).toThrow(SqlRejectedError);
    expect(() => validateReadOnlySql(query)).toThrow(reason);
  });
});
