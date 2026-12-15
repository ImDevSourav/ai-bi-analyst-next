import { afterAll, describe, expect, test } from "vitest";

import { TEST_WORKSPACE_ID, OTHER_WORKSPACE_ID } from "../../test/workspaces";
import { closeDb } from "@/server/db/client";
import { API_KEY_PREFIX, createApiKey, generateApiKey, hashApiKey, listApiKeys, revokeApiKey, verifyApiKey } from "./api-keys";
import { contextFromApiKey } from "./context";

describe("generateApiKey", () => {
  test("produces a prefixed, unguessable token and stores only its hash", () => {
    const a = generateApiKey();
    const b = generateApiKey();

    expect(a.token.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(a.token.length).toBeGreaterThan(30);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashApiKey(a.token));
    expect(a.hash).not.toContain(a.token);
    expect(a.token.startsWith(a.prefix)).toBe(true);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("api keys (database)", () => {
  afterAll(async () => {
    await closeDb();
  });

  test("a created key verifies to its workspace, and its secret is not stored", async () => {
    const { token, record } = await createApiKey(TEST_WORKSPACE_ID, "ci", null);

    expect(await verifyApiKey(token)).toEqual({ keyId: record.id, workspaceId: TEST_WORKSPACE_ID });
    const listed = await listApiKeys(TEST_WORKSPACE_ID);
    expect(JSON.stringify(listed)).not.toContain(token);
    await revokeApiKey(TEST_WORKSPACE_ID, record.id);
  });

  test("a revoked key stops working", async () => {
    const { token, record } = await createApiKey(TEST_WORKSPACE_ID, "temp", null);

    expect(await revokeApiKey(TEST_WORKSPACE_ID, record.id)).toBe(true);

    expect(await verifyApiKey(token)).toBeNull();
    expect(await revokeApiKey(TEST_WORKSPACE_ID, record.id)).toBe(false);
  });

  test("a workspace cannot revoke another workspace's key", async () => {
    const { token, record } = await createApiKey(TEST_WORKSPACE_ID, "private", null);

    expect(await revokeApiKey(OTHER_WORKSPACE_ID, record.id)).toBe(false);
    expect(await verifyApiKey(token)).not.toBeNull();
    await revokeApiKey(TEST_WORKSPACE_ID, record.id);
  });

  test.each(["", "nope", `${API_KEY_PREFIX}wrong`, "Bearer"])("rejects the unknown token %j", async (token) => {
    expect(await verifyApiKey(token)).toBeNull();
  });

  test("a bearer header becomes a read-only workspace context", async () => {
    const { token, record } = await createApiKey(TEST_WORKSPACE_ID, "http", null);

    const context = await contextFromApiKey(new Headers({ authorization: `Bearer ${token}` }));

    expect(context).toEqual({
      actor: { type: "api-key", keyId: record.id },
      workspaceId: TEST_WORKSPACE_ID,
      role: "member",
    });
    expect(await contextFromApiKey(new Headers())).toBeNull();
    expect(await contextFromApiKey(new Headers({ authorization: "Basic abc" }))).toBeNull();
    await revokeApiKey(TEST_WORKSPACE_ID, record.id);
  });
});
