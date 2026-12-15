import { sql } from "drizzle-orm";

import { currentWorkspaceId, withGovernedReadTx } from "@/server/db/client";

import { AnalyticsInputError } from "../common";
import { SqlRejectedError, validateReadOnlySql } from "./validate";

export const MAX_RESULT_ROWS = 100;
export const QUERY_TIMEOUT_MS = 5_000;

const POSTGRES_TIMEOUT_CODE = "57014"; // query_canceled
const POSTGRES_SYNTAX_PREFIX = "42"; // syntax error or access rule violation

export interface QueryResult {
  readonly sql: string;
  readonly columns: readonly string[];
  readonly rows: readonly Record<string, unknown>[];
  readonly rowCount: number;
  readonly truncated: boolean;
}

function plain(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString().slice(0, value.toISOString().endsWith("T00:00:00.000Z") ? 10 : 19);
  if (typeof value === "bigint") return Number(value);
  return value;
}

function errorCode(error: unknown): string | undefined {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  return typeof cause === "object" && cause !== null && "code" in cause ? String((cause as { code: unknown }).code) : undefined;
}

function postgresMessage(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  return cause instanceof Error ? cause.message : "the database rejected the query";
}

/**
 * Validate, then run model-written SQL for the current workspace. The statement is wrapped so
 * the row cap is enforced by Postgres and not by trusting the model's own LIMIT.
 */
export async function runGovernedQuery(rawSql: string): Promise<QueryResult> {
  const workspaceId = currentWorkspaceId();
  if (!workspaceId) throw new AnalyticsInputError("No workspace is selected for this query.");

  let statement: string;
  try {
    statement = validateReadOnlySql(rawSql);
  } catch (error) {
    if (error instanceof SqlRejectedError) throw new AnalyticsInputError(error.message);
    throw error;
  }

  const wrapped = `select * from (\n${statement}\n) as governed limit ${MAX_RESULT_ROWS + 1}`;
  try {
    const rows = await withGovernedReadTx(workspaceId, QUERY_TIMEOUT_MS, async (tx) =>
      Array.from(await tx.execute(sql.raw(wrapped))) as Record<string, unknown>[],
    );
    const truncated = rows.length > MAX_RESULT_ROWS;
    const kept = rows.slice(0, MAX_RESULT_ROWS).map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, plain(value)])),
    );
    return { sql: statement, columns: Object.keys(rows[0] ?? {}), rows: kept, rowCount: kept.length, truncated };
  } catch (error) {
    const code = errorCode(error);
    if (code === POSTGRES_TIMEOUT_CODE) {
      throw new AnalyticsInputError(`The query took longer than ${QUERY_TIMEOUT_MS / 1000} seconds. Make it narrower or aggregate more.`);
    }
    if (code?.startsWith(POSTGRES_SYNTAX_PREFIX)) throw new AnalyticsInputError(`The database could not run the query: ${postgresMessage(error)}`);
    throw error;
  }
}
