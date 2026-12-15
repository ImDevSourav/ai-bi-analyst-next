import { createHash, randomBytes } from "node:crypto";

import { and, desc, eq, gt, isNull, like } from "drizzle-orm";

import { getRawDb } from "@/server/db/client";
import { shareLinks } from "@/server/db/schema";

export const SHARE_TOKEN_PREFIX = "bish_";
export const SHARE_LINK_DAYS = 30;
const SECRET_BYTES = 24;
const MS_PER_DAY = 86_400_000;

export const hashShareToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export interface ShareLinkRecord {
  readonly id: string; // the hash prefix, enough to pick one to revoke without exposing the hash
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
}

const ID_LENGTH = 12;
const toRecord = (row: typeof shareLinks.$inferSelect): ShareLinkRecord => ({
  id: row.tokenHash.slice(0, ID_LENGTH),
  createdAt: row.createdAt,
  expiresAt: row.expiresAt,
  revokedAt: row.revokedAt,
});

/** The returned token is the only copy that ever exists. */
export async function createShareLink(
  workspaceId: string,
  dashboardId: string,
  createdBy: string | null,
  now: Date = new Date(),
): Promise<{ token: string; record: ShareLinkRecord }> {
  const token = `${SHARE_TOKEN_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
  const [row] = await getRawDb()
    .insert(shareLinks)
    .values({
      tokenHash: hashShareToken(token),
      workspaceId,
      dashboardId,
      createdBy,
      expiresAt: new Date(now.getTime() + SHARE_LINK_DAYS * MS_PER_DAY),
    })
    .returning();
  return { token, record: toRecord(row) };
}

/** The dashboard a live (unrevoked, unexpired) token points at. */
export async function resolveShareLink(token: string): Promise<{ workspaceId: string; dashboardId: string } | null> {
  if (!token.startsWith(SHARE_TOKEN_PREFIX)) return null;
  const [row] = await getRawDb()
    .select({ workspaceId: shareLinks.workspaceId, dashboardId: shareLinks.dashboardId })
    .from(shareLinks)
    .where(and(eq(shareLinks.tokenHash, hashShareToken(token)), isNull(shareLinks.revokedAt), gt(shareLinks.expiresAt, new Date())));
  return row ?? null;
}

export async function listShareLinks(workspaceId: string, dashboardId: string): Promise<ShareLinkRecord[]> {
  const rows = await getRawDb()
    .select()
    .from(shareLinks)
    .where(and(eq(shareLinks.workspaceId, workspaceId), eq(shareLinks.dashboardId, dashboardId)))
    .orderBy(desc(shareLinks.createdAt));
  return rows.map(toRecord);
}

/** `id` is the prefix from `listShareLinks`. Returns false when nothing live matched. */
export async function revokeShareLink(workspaceId: string, dashboardId: string, id: string): Promise<boolean> {
  if (!/^[0-9a-f]{12}$/.test(id)) return false;
  const rows = await getRawDb()
    .update(shareLinks)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(shareLinks.workspaceId, workspaceId),
        eq(shareLinks.dashboardId, dashboardId),
        isNull(shareLinks.revokedAt),
        like(shareLinks.tokenHash, `${id}%`),
      ),
    )
    .returning({ tokenHash: shareLinks.tokenHash });
  return rows.length > 0;
}
