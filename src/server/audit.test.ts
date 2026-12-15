import { afterAll, describe, expect, test } from "vitest";

import { closeDb, runWithWorkspace } from "@/server/db/client";
import { OTHER_WORKSPACE_ID, TEST_WORKSPACE_ID } from "../test/workspaces";
import { listAudit, recordAudit } from "./audit";

describe.skipIf(!process.env.DATABASE_URL)("audit log", () => {
  afterAll(async () => {
    await closeDb();
  });

  test("records an event that only its own workspace can read", async () => {
    const marker = `key-${Date.now()}`;
    await recordAudit({
      workspaceId: TEST_WORKSPACE_ID,
      actor: { type: "api-key", keyId: marker },
      action: "api_key.created",
      target: marker,
      metadata: { name: "ci" },
    });

    const mine = await runWithWorkspace(TEST_WORKSPACE_ID, () => listAudit(50));
    const theirs = await runWithWorkspace(OTHER_WORKSPACE_ID, () => listAudit(50));

    const entry = mine.find((e) => e.target === marker);
    expect(entry).toMatchObject({ action: "api_key.created", actor: "API key", metadata: { name: "ci" } });
    expect(theirs.find((e) => e.target === marker)).toBeUndefined();
  });

  test("does not throw when the write fails", async () => {
    await expect(
      recordAudit({
        workspaceId: "11111111-1111-4111-8111-111111111111", // no such workspace: foreign key fails
        actor: { type: "api-key", keyId: "x" },
        action: "question.asked",
      }),
    ).resolves.toBeUndefined();
  });
});
