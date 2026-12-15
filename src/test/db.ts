import { afterAll, beforeEach, describe } from "vitest";

import { closeDb, enterWorkspace } from "@/server/db/client";

import { TEST_WORKSPACE_ID } from "./workspaces";

/**
 * Integration suites run only when DATABASE_URL is set (always in CI). Each test starts
 * scoped to the seeded test workspace, exactly as a signed-in request would be.
 */
export function describeWithDb(name: string, body: () => void): void {
  describe.skipIf(!process.env.DATABASE_URL)(name, () => {
    beforeEach(() => {
      enterWorkspace(TEST_WORKSPACE_ID);
    });
    afterAll(async () => {
      await closeDb();
    });
    body();
  });
}
