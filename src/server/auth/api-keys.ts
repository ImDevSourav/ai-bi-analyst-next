import { createHash, randomBytes } from "node:crypto";

import { and, desc, eq, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { getRawDb } from "@/server/db/client";
import { apiKeys } from "@/server/db/schema";

export const API_KEY_PREFIX = "biak_";
const SECRET_BYTES = 24;
const DISPLAY_PREFIX_LENGTH = 12;
const LAST_USED_RESOLUTION = "1 minute";

export interface GeneratedKey {
  /** Shown to the user once and never stored. */
  readonly token: string;
  readonly prefix: string;
  readonly hash: string;
}

export const hashApiKey = (token: string): string => createHash("sha256").update(token).digest("hex");

export function generateApiKey(): GeneratedKey {
  const token = `${API_KEY_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
  return { token, prefix: token.slice(0, DISPLAY_PREFIX_LENGTH), hash: hashApiKey(token) };
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export async function createApiKey(
  workspaceId: string,
  name: string,
  createdBy: string | null,
): Promise<{ record: ApiKeyRecord; token: string }> {
  const key = generateApiKey();
  const [row] = await getRawDb()
    .insert(apiKeys)
    .values({ workspaceId, name, keyPrefix: key.prefix, keyHash: key.hash, createdBy })
    .returning();
  return { token: key.token, record: toRecord(row) };
}

const toRecord = (row: typeof apiKeys.$inferSelect): ApiKeyRecord => ({
  id: row.id,
  name: row.name,
  keyPrefix: row.keyPrefix,
  createdAt: row.createdAt,
  lastUsedAt: row.lastUsedAt,
  revokedAt: row.revokedAt,
});

export async function listApiKeys(workspaceId: string): Promise<ApiKeyRecord[]> {
  const rows = await getRawDb().select().from(apiKeys).where(eq(apiKeys.workspaceId, workspaceId)).orderBy(desc(apiKeys.createdAt));
  return rows.map(toRecord);
}

/** Returns false when the key does not exist in this workspace or was already revoked. */
export async function revokeApiKey(workspaceId: string, keyId: string): Promise<boolean> {
  const rows = await getRawDb()
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.workspaceId, workspaceId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  return rows.length > 0;
}

export interface VerifiedKey {
  readonly keyId: string;
  readonly workspaceId: string;
}

/** The workspace a valid, unrevoked key belongs to, or null. */
export async function verifyApiKey(token: string): Promise<VerifiedKey | null> {
  if (!token.startsWith(API_KEY_PREFIX)) return null;
  const hash = hashApiKey(token);
  const [row] = await getRawDb()
    .select({ id: apiKeys.id, workspaceId: apiKeys.workspaceId })
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, hash), isNull(apiKeys.revokedAt)));
  if (!row) return null;

  // Cheap "last used" bookkeeping: at most one write per key per minute.
  await getRawDb().execute(sql`
    update api_keys set last_used_at = now()
    where id = ${row.id} and (last_used_at is null or last_used_at < now() - ${LAST_USED_RESOLUTION}::interval)`);
  return { keyId: row.id, workspaceId: row.workspaceId };
}
