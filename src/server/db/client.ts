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

// Reuse one pool across hot reloads in dev instead of leaking connections.
const globalForDb = globalThis as unknown as {
  __biDb?: ReturnType<typeof createDb>;
};

export function getDb() {
  globalForDb.__biDb ??= createDb();
  return globalForDb.__biDb.db;
}

export async function isDatabaseReachable(): Promise<boolean> {
  try {
    globalForDb.__biDb ??= createDb();
    await globalForDb.__biDb.client`select 1`;
    return true;
  } catch (error) {
    console.error("database health check failed", error);
    return false;
  }
}
