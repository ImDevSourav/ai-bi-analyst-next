"use server";

import { revalidatePath } from "next/cache";

import { sendDigest } from "@/modules/alerts/send";
import { recordAudit } from "@/server/audit";
import { requirePageContext } from "@/server/auth/context";
import { InvalidWebhookError, getAlertSettings, parseRecipients, saveAlertSettings } from "@/server/alerts/settings";
import { consumeRateLimit } from "@/server/rate-limit";

const TESTS_PER_HOUR = 5;
const HOUR_SECONDS = 3600;
const MAX_WEBHOOK_LENGTH = 300;

export interface AlertsFormState {
  readonly error?: string;
  readonly message?: string;
  /** What was typed, so a rejected form keeps it. */
  readonly recipients?: string;
}

export async function saveAlertsAction(_previous: AlertsFormState, formData: FormData): Promise<AlertsFormState> {
  const context = await requirePageContext("alerts:manage");
  const typedRecipients = String(formData.get("recipients") ?? "");
  const recipients = parseRecipients(typedRecipients);
  if (!recipients.ok) return { error: recipients.error, recipients: typedRecipients };

  const webhookInput = String(formData.get("slackWebhook") ?? "").trim();
  if (webhookInput.length > MAX_WEBHOOK_LENGTH) return { error: "That Slack webhook is too long." };
  const removeWebhook = formData.get("removeSlackWebhook") === "on";
  const slackWebhook = removeWebhook ? null : webhookInput === "" ? undefined : webhookInput;

  try {
    await saveAlertSettings(context.workspaceId, { enabled: formData.get("enabled") === "on", recipients: recipients.value, slackWebhook });
  } catch (error) {
    if (error instanceof InvalidWebhookError) return { error: error.message };
    throw error;
  }
  await recordAudit({
    workspaceId: context.workspaceId,
    actor: context.actor,
    action: "alerts.settings_changed",
    metadata: { enabled: formData.get("enabled") === "on", recipients: recipients.value.length, slackChanged: slackWebhook !== undefined },
  });
  revalidatePath("/settings/alerts");
  return { message: "Saved." };
}

export async function sendTestDigestAction(): Promise<AlertsFormState> {
  const context = await requirePageContext("alerts:manage");
  const limit = await consumeRateLimit({ key: `digest-test:${context.workspaceId}`, limit: TESTS_PER_HOUR, windowSeconds: HOUR_SECONDS });
  if (!limit.allowed) return { error: `Test digests are limited to ${TESTS_PER_HOUR} an hour. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.` };

  const settings = await getAlertSettings(context.workspaceId);
  if (settings.recipients.length === 0 && !settings.hasSlackWebhook) return { error: "Save a recipient or a Slack webhook first." };

  const outcome = await sendDigest(context.workspaceId, { recordAsSent: false });
  const channels = `Email: ${outcome.email}. Slack: ${outcome.slack}.`;
  return outcome.status === "sent" ? { message: `${outcome.detail} ${channels}` } : { error: `${outcome.detail} ${channels}` };
}
