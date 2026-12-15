import { afterAll, describe } from "vitest";

import { closeDb } from "@/server/db/client";

/** Integration suites run only when DATABASE_URL is set (always in CI); the database is seeded in global setup. */
export function describeWithDb(name: string, body: () => void): void {
  describe.skipIf(!process.env.DATABASE_URL)(name, () => {
    afterAll(async () => {
      await closeDb();
    });
    body();
  });
}
