import path from "node:path";

import { seedFromDirectory } from "../modules/ingestion/seed";
import { closeDb, getDb } from "../server/db/client";

/** Seed the database once before any integration test runs. */
export default async function setup(): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  await seedFromDirectory(path.resolve("data", "seed"), getDb());
  await closeDb();
}
