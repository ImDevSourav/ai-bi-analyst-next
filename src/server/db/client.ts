import { AsyncLocalStorage } from "node:async_hooks";

import { sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { getEnv } from "@/server/env";

import * as schema from "./schema";

const POOL_MAX_CONNECTIONS = 10;
const IDLE_TIMEOUT_SECONDS = 20;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createDb() {
  const client = postgres(getEnv().DATABASE_URL, {
    max: POOL_MAX_CONNECTIONS,
    idle_timeout: IDLE_TIMEOUT_SECONDS,
  });
  return { client, db: drizzle(client, { schema }) };
}

/** The full Drizzle database, for auth tables, key lookups and other unscoped work. */
export type AppDb = ReturnType<typeof createDb>["db"];
export type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

/** The only thing analytics code needs: run a query, get rows back. */
export interface Database {
  execute<T extends Record<string, unknown>>(query: SQL): Promise<T[]>;
}

// Reuse one pool across hot reloads in dev instead of leaking connections.
const globalForDb = globalThis as unknown as { __biDb?: ReturnType<typeof createDb> };

function connection() {
  globalForDb.__biDb ??= createDb();
  return globalForDb.__biDb;
}

export function getRawDb(): AppDb {
  return connection().db;
}

export async function closeDb(): Promise<void> {
  const current = globalForDb.__biDb;
  globalForDb.__biDb = undefined;
  await current?.client.end();
}

// ---- Tenant scoping -------------------------------------------------------
//
// Row-level security policies compare each row's workspace_id with the
// `app.workspace_id` setting. We set it per query, inside a short transaction
// (`set_config(..., true)` lasts only for that transaction), so a pooled
// connection can never carry one workspace's identity into another request.

const workspaceStore = new AsyncLocalStorage<{ workspaceId: string }>();

function assertWorkspaceId(workspaceId: string): string {
  if (!UUID_PATTERN.test(workspaceId)) throw new Error("workspace id must be a UUID");
  return workspaceId;
}

const setWorkspace = (workspaceId: string) => sql`select set_config('app.workspace_id', ${workspaceId}, true)`;

/** Everything `getDb()` does inside `fn` is limited to this workspace. */
export function runWithWorkspace<T>(workspaceId: string, fn: () => Promise<T>): Promise<T> {
  return workspaceStore.run({ workspaceId: assertWorkspaceId(workspaceId) }, fn);
}

/** Scope the rest of the current async context (scripts and tests; request code uses runWithWorkspace). */
export function enterWorkspace(workspaceId: string): void {
  workspaceStore.enterWith({ workspaceId: assertWorkspaceId(workspaceId) });
}

export function currentWorkspaceId(): string | undefined {
  return workspaceStore.getStore()?.workspaceId;
}

/** A single transaction scoped to one workspace, for writes that must be atomic. */
export function withWorkspaceTx<T>(workspaceId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const id = assertWorkspaceId(workspaceId);
  return getRawDb().transaction(async (tx) => {
    await tx.execute(setWorkspace(id));
    return fn(tx);
  });
}

/** The role governed queries run as: it can read the four business tables and nothing else. */
const QUERY_ROLE = "bi_query";

export class ScopeEscapedError extends Error {
  constructor() {
    super("the query changed its workspace scope");
    this.name = "ScopeEscapedError";
  }
}

/**
 * One read-only transaction for untrusted SQL: scoped to the workspace, limited to the query
 * role, and cancelled after `timeoutMs`. Afterwards it checks that the workspace setting was
 * not changed by the query (for example through set_config), and fails if it was.
 */
export function withGovernedReadTx<T>(
  workspaceId: string,
  timeoutMs: number,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const id = assertWorkspaceId(workspaceId);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new Error("timeout must be a positive integer");
  return getRawDb().transaction(
    async (tx) => {
      await tx.execute(setWorkspace(id));
      await tx.execute(sql.raw(`set local statement_timeout = ${timeoutMs}`));
      await tx.execute(sql.raw(`set local role ${QUERY_ROLE}`));
      const result = await fn(tx);
      const [after] = Array.from(await tx.execute(sql`select current_setting('app.workspace_id', true) as id`));
      if (after?.id !== id) throw new ScopeEscapedError();
      return result;
    },
    { accessMode: "read only" },
  );
}

function scopedDatabase(workspaceId: string): Database {
  return {
    execute: (query) =>
      withWorkspaceTx(workspaceId, async (tx) => Array.from(await tx.execute(query)) as never),
  };
}

const unscopedDatabase: Database = {
  execute: async (query) => Array.from(await getRawDb().execute(query)) as never,
};

/**
 * The database for the current request. Inside `runWithWorkspace` it is scoped to that
 * workspace; outside, no tenant is set, so row-level security returns no tenant rows.
 */
export function getDb(): Database {
  const workspaceId = currentWorkspaceId();
  return workspaceId ? scopedDatabase(workspaceId) : unscopedDatabase;
}

// ---- Health ---------------------------------------------------------------

export async function isDatabaseReachable(): Promise<boolean> {
  try {
    await connection().client`select 1`;
    return true;
  } catch (error) {
    console.error("database health check failed", error);
    return false;
  }
}

/** False when the app role could bypass row-level security (superuser or BYPASSRLS). */
export async function isRowLevelSecurityEnforced(): Promise<boolean> {
  const [role] = await connection().client<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
    select rolsuper, rolbypassrls from pg_roles where rolname = current_user`;
  return Boolean(role) && !role.rolsuper && !role.rolbypassrls;
}
