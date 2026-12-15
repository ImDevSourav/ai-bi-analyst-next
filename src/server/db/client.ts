import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { getEnv } from "@/server/env";

import * as schema from "./schema";

const POOL_MAX_CONNECTIONS = 10;
const IDLE_TIMEOUT_SECONDS = 20;

function createDb() {
  const client = postgres(getEnv().DATABASE_URL, {
    max: POOL_MAX_CONNECTIONS,
    idle_timeout: IDLE_TIMEOUT_SECONDS,
  });
  return { client, db: drizzle(client, { schema }) };
}

export type Database = ReturnType<typeof createDb>["db"];

// Reuse one pool across hot reloads in dev instead of leaking connections.
const globalForDb = globalThis as unknown as {
  __biDb?: ReturnType<typeof createDb>;
};

function connection() {
  globalForDb.__biDb ??= createDb();
  return globalForDb.__biDb;
}

export function getDb(): Database {
  return connection().db;
}

export async function closeDb(): Promise<void> {
  const current = globalForDb.__biDb;
  globalForDb.__biDb = undefined;
  await current?.client.end();
}

export async function isDatabaseReachable(): Promise<boolean> {
  try {
    await connection().client`select 1`;
    return true;
  } catch (error) {
    console.error("database health check failed", error);
    return false;
  }
}
