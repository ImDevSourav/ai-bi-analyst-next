import { and, eq, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";

import { getRawDb } from "@/server/db/client";
import { alertSettings } from "@/server/db/schema";
import { seal, unseal } from "@/server/secret-box";

import { isSlackWebhook } from "./delivery";

export const MAX_RECIPIENTS = 10;
export const DIGEST_INTERVAL_DAYS = 6; // weekly, with a day of slack so a late run is not skipped
const MS_PER_DAY = 86_400_000;
const MAX_SHOWN_ADDRESS = 60;

export interface AlertSettingsView {
  readonly enabled: boolean;
  readonly recipients: readonly string[];
  /** Whether a webhook is stored. The URL itself is never returned. */
  readonly hasSlackWebhook: boolean;
  readonly lastDigestAt: Date | null;
}

const EMPTY: AlertSettingsView = { enabled: false, recipients: [], hasSlackWebhook: false, lastDigestAt: null };

export async function getAlertSettings(workspaceId: string): Promise<AlertSettingsView> {
  const [row] = await getRawDb().select().from(alertSettings).where(eq(alertSettings.workspaceId, workspaceId));
  if (!row) return EMPTY;
  return { enabled: row.enabled, recipients: row.recipients, hasSlackWebhook: row.slackWebhookEncrypted !== null, lastDigestAt: row.lastDigestAt };
}

/** The decrypted webhook, for sending only. */
export async function getSlackWebhook(workspaceId: string): Promise<string | null> {
  const [row] = await getRawDb().select({ value: alertSettings.slackWebhookEncrypted }).from(alertSettings).where(eq(alertSettings.workspaceId, workspaceId));
  return row?.value ? unseal(row.value) : null;
}

const recipientsSchema = z.array(z.email()).max(MAX_RECIPIENTS, `Use at most ${MAX_RECIPIENTS} recipients`);

/** Splits "a@x.com, b@y.com" (commas, spaces or new lines) and validates every address. */
export function parseRecipients(input: string): { ok: true; value: string[] } | { ok: false; error: string } {
  const unique = [...new Set(input.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
  const invalid = unique.find((address) => !z.email().safeParse(address).success);
  if (invalid) return { ok: false, error: `"${invalid.slice(0, MAX_SHOWN_ADDRESS)}" is not a valid email address.` };
  const parsed = recipientsSchema.safeParse(unique);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: parsed.error.issues[0].message };
}

export interface AlertSettingsInput {
  readonly enabled: boolean;
  readonly recipients: readonly string[];
  /** undefined keeps the stored webhook, null removes it, a string replaces it. */
  readonly slackWebhook?: string | null;
}

export class InvalidWebhookError extends Error {
  constructor() {
    super("The Slack webhook must be an https://hooks.slack.com/services/… URL.");
    this.name = "InvalidWebhookError";
  }
}

export async function saveAlertSettings(workspaceId: string, input: AlertSettingsInput): Promise<void> {
  if (typeof input.slackWebhook === "string" && !isSlackWebhook(input.slackWebhook)) throw new InvalidWebhookError();
  const webhookChange =
    input.slackWebhook === undefined ? {} : { slackWebhookEncrypted: input.slackWebhook === null ? null : seal(input.slackWebhook) };
  const values = { enabled: input.enabled, recipients: [...input.recipients], updatedAt: new Date(), ...webhookChange };
  await getRawDb()
    .insert(alertSettings)
    .values({ workspaceId, ...values })
    .onConflictDoUpdate({ target: alertSettings.workspaceId, set: values });
}

/** Workspaces that want a digest and have not had one in the last week. */
export async function workspacesDueForDigest(now: Date = new Date(), limit = 50): Promise<string[]> {
  const cutoff = new Date(now.getTime() - DIGEST_INTERVAL_DAYS * MS_PER_DAY);
  const rows = await getRawDb()
    .select({ workspaceId: alertSettings.workspaceId })
    .from(alertSettings)
    .where(and(eq(alertSettings.enabled, true), or(isNull(alertSettings.lastDigestAt), lt(alertSettings.lastDigestAt, cutoff))))
    .limit(limit);
  return rows.map((r) => r.workspaceId);
}

export async function markDigestSent(workspaceId: string, at: Date = new Date()): Promise<void> {
  await getRawDb().update(alertSettings).set({ lastDigestAt: at }).where(eq(alertSettings.workspaceId, workspaceId));
}

export async function deleteAlertSettings(workspaceId: string): Promise<void> {
  await getRawDb().delete(alertSettings).where(eq(alertSettings.workspaceId, workspaceId));
}
