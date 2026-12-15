import { sql, type SQL } from "drizzle-orm";

import type { Database } from "@/server/db/client";

export type { Database };

/** Inclusive ISO date range (YYYY-MM-DD). Either end may be omitted. */
export interface DateRange {
  readonly start?: string;
  readonly end?: string;
}

/** Thrown for caller mistakes (bad month, no data to compare), not for bugs. */
export class AnalyticsInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalyticsInputError";
  }
}

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function checkMonth(month: string): string {
  if (!MONTH_PATTERN.test(month)) {
    throw new AnalyticsInputError(`month must look like YYYY-MM, got '${month}'`);
  }
  return month;
}

export function round2(value: number | string | null | undefined): number {
  const rounded = Number(Number(value ?? 0).toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

export function round1(value: number): number {
  const rounded = Number(value.toFixed(1));
  return rounded === 0 ? 0 : rounded;
}

export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return round1(((current - previous) / previous) * 100);
}

/** `AND col >= start AND col <= end`, or nothing when the range is open. */
export function dateFilter(range: DateRange, column: SQL): SQL {
  const clauses: SQL[] = [];
  if (range.start) clauses.push(sql`${column} >= ${range.start}::date`);
  if (range.end) clauses.push(sql`${column} <= ${range.end}::date`);
  return clauses.length > 0 ? sql`AND ${sql.join(clauses, sql` AND `)}` : sql``;
}

export async function queryRows<T extends Record<string, unknown>>(
  db: Database,
  query: SQL,
): Promise<T[]> {
  return db.execute<T>(query);
}

export async function queryScalar<T>(db: Database, query: SQL): Promise<T | null> {
  const rows = await queryRows<Record<string, T>>(db, query);
  const first = rows[0];
  return first ? (Object.values(first)[0] ?? null) : null;
}

export const ORDER_DATE = sql.raw("o.order_date");

export async function dataRange(db: Database): Promise<{ start: string; end: string }> {
  const [row] = await queryRows<{ first: string | null; last: string | null }>(
    db,
    sql`SELECT min(order_date)::text AS first, max(order_date)::text AS last FROM orders`,
  );
  if (!row?.first || !row.last) throw new Error("no orders in the database; seed data first");
  return { start: row.first, end: row.last };
}

/** False for a brand-new workspace that has no orders yet. */
export async function hasData(db: Database): Promise<boolean> {
  const exists = await queryScalar<boolean>(db, sql`select exists (select 1 from orders)`);
  return exists === true;
}
