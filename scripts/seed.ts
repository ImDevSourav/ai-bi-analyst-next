import path from "node:path";

import { seedFromDirectory } from "../src/modules/ingestion/seed";
import { getDb, closeDb } from "../src/server/db/client";

const SEED_DIRECTORY = path.resolve(process.cwd(), "data", "seed");

async function main(): Promise<void> {
  const report = await seedFromDirectory(SEED_DIRECTORY, getDb());
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`seed failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
