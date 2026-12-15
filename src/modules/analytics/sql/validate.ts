/**
 * The first of three gates for model-written SQL (the others: a read-only transaction and a
 * role that can only read the business tables). It parses the text and accepts a single plain
 * SELECT over an allow-list of tables and functions. Everything else is rejected with a reason
 * the model can act on. Allow-lists, never block-lists: anything not named here is refused.
 */
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { parse, type Statement } from "pgsql-ast-parser";

import * as authSchema from "@/server/db/auth-schema";
import * as appSchema from "@/server/db/schema";

export const QUERYABLE_TABLES: ReadonlySet<string> = new Set(["customers", "products", "orders", "order_items"]);

export const ALLOWED_FUNCTIONS: ReadonlySet<string> = new Set([
  // aggregates and windows
  "count", "sum", "avg", "min", "max", "stddev", "variance",
  "row_number", "rank", "dense_rank", "ntile", "lag", "lead", "first_value", "last_value",
  // numbers
  "round", "abs", "ceil", "ceiling", "floor", "trunc", "mod", "power", "sqrt", "ln", "sign", "greatest", "least", "nullif", "coalesce",
  // text
  "lower", "upper", "length", "substr", "substring", "trim", "ltrim", "rtrim", "replace", "concat", "concat_ws", "left", "right", "initcap", "split_part",
  // dates
  "date_trunc", "date_part", "to_char", "to_date", "age", "now", "generate_series",
  // syntax the parser reports as a call
  "exists",
]);

export const MAX_SQL_LENGTH = 4000;

/** Every table in the app, so a WITH name can never shadow one (and hide a forbidden table). */
const APP_TABLE_NAMES: ReadonlySet<string> = new Set(
  [...Object.values(appSchema), ...Object.values(authSchema)]
    .flatMap((value: unknown) => (is(value, PgTable) ? [getTableName(value)] : [])),
);

export class SqlRejectedError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "SqlRejectedError";
  }
}

const reject = (reason: string): never => {
  throw new SqlRejectedError(reason);
};

const SELECT_LIKE = new Set(["select", "union", "union all", "values", "with"]);

interface TableUse {
  readonly name: string;
  readonly schema?: string;
}

interface Findings {
  tables: TableUse[];
  calls: string[];
  cteNames: string[];
  lockingClause: boolean;
  badBinding: string | null;
}

type Node = Record<string, unknown>;
const isNode = (value: unknown): value is Node => value !== null && typeof value === "object";

/**
 * Walks every node of the parsed statement, so a table or function is found wherever the grammar
 * allows it (window clauses, LIMIT, subqueries in any position), not only where a visitor looks.
 */
function inspect(statement: Statement): Findings {
  const found: Findings = { tables: [], calls: [], cteNames: [], lockingClause: false, badBinding: null };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isNode(value)) return;
    if (value.type === "table" && isNode(value.name)) {
      found.tables.push({ name: String(value.name.name), schema: value.name.schema as string | undefined });
    }
    if (value.type === "call" && isNode(value.function)) {
      const { name, schema } = value.function;
      found.calls.push(schema ? `${String(schema)}.${String(name)}` : String(name));
    }
    if (value.type === "with" && Array.isArray(value.bind)) {
      for (const binding of value.bind as Node[]) {
        found.cteNames.push(String((binding.alias as Node).name));
        const kind = String((binding.statement as Node).type);
        if (!SELECT_LIKE.has(kind)) found.badBinding = kind;
      }
    }
    if (isNode(value.for)) found.lockingClause = true;
    Object.values(value).forEach(visit);
  };
  visit(statement);
  return found;
}

function checkTables(found: Findings): void {
  for (const name of found.cteNames) {
    if (APP_TABLE_NAMES.has(name) || name.startsWith("pg_")) {
      reject(`"${name}" cannot be used as a WITH name; choose a different name for it.`);
    }
  }
  const ctes = new Set(found.cteNames);
  for (const table of found.tables) {
    const { name, schema } = table;
    if (schema !== undefined && schema !== "public") reject(`Schema "${schema}" is not available. Use only the tables listed.`);
    if (schema === undefined && ctes.has(name)) continue;
    if (!QUERYABLE_TABLES.has(name)) {
      reject(`Table "${name}" is not available. You can query: ${[...QUERYABLE_TABLES].join(", ")}.`);
    }
  }
}

function checkFunctions(found: Findings): void {
  for (const call of found.calls) {
    if (!ALLOWED_FUNCTIONS.has(call)) reject(`Function "${call}" is not allowed in analytics queries.`);
  }
}

/** Returns the statement text to run (no trailing semicolon), or throws `SqlRejectedError`. */
export function validateReadOnlySql(input: string): string {
  const text = input.trim().replace(/;\s*$/, "").trim();
  if (text.length === 0) reject("The query is empty.");
  if (text.length > MAX_SQL_LENGTH) reject(`The query is longer than ${MAX_SQL_LENGTH} characters.`);
  if (text.includes(";")) reject("Send one statement without semicolons.");

  let statements: Statement[];
  try {
    statements = parse(text);
  } catch {
    return reject("The query is not valid SQL that can be checked. Use plain SELECT syntax (no $$ quoting, no recursive WITH).");
  }
  if (statements.length !== 1) reject("Send exactly one statement.");
  const [statement] = statements;
  if (!SELECT_LIKE.has(statement.type)) reject("Only SELECT queries are allowed. Nothing can be changed.");

  const found = inspect(statement);
  if (found.lockingClause) reject("Locking clauses (FOR UPDATE / FOR SHARE) are not allowed.");
  if (found.badBinding) reject("WITH queries must be SELECTs; data-changing WITH statements are not allowed.");
  checkTables(found);
  checkFunctions(found);
  return text;
}
