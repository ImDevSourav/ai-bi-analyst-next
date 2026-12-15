import { runWithWorkspace } from "@/server/db/client";
import { recordAudit } from "@/server/audit";
import { emailConfigured, sendEmail, sendSlack } from "@/server/alerts/delivery";
import { getAlertSettings, getSlackWebhook, markDigestSent } from "@/server/alerts/settings";

import { buildDigest, digestHtml, digestSubject, digestText } from "./digest";

type ChannelResult = "sent" | "failed" | "not configured";

export interface DigestOutcome {
  readonly workspaceId: string;
  readonly status: "sent" | "skipped" | "failed";
  readonly email: ChannelResult;
  readonly slack: ChannelResult;
  /** Safe to show to an admin: never contains addresses or webhook URLs. */
  readonly detail: string;
}

export interface SendOptions {
  /** Count this as the week's digest. A manual test leaves the schedule alone. */
  readonly recordAsSent: boolean;
}

async function attempt(send: () => Promise<void>): Promise<{ result: ChannelResult; error?: string }> {
  try {
    await send();
    return { result: "sent" };
  } catch (error) {
    return { result: "failed", error: error instanceof Error ? error.message : "unknown error" };
  }
}

/** Builds the workspace's digest and sends it to each configured channel. One failing channel never blocks the other. */
export async function sendDigest(workspaceId: string, options: SendOptions): Promise<DigestOutcome> {
  const settings = await getAlertSettings(workspaceId);
  const webhook = settings.hasSlackWebhook ? await getSlackWebhook(workspaceId) : null;
  const wantsEmail = settings.recipients.length > 0;
  const outcome = (status: DigestOutcome["status"], detail: string, email: ChannelResult = "not configured", slack: ChannelResult = "not configured"): DigestOutcome =>
    ({ workspaceId, status, email, slack, detail });

  if (!wantsEmail && !webhook) return outcome("skipped", "Add a recipient or a Slack webhook first.");
  const digest = await runWithWorkspace(workspaceId, buildDigest);
  if (!digest) return outcome("skipped", "There is no data to summarise yet.");

  const text = digestText(digest);
  const [email, slack] = await Promise.all([
    wantsEmail
      ? emailConfigured()
        ? attempt(() => sendEmail({ to: settings.recipients, subject: digestSubject(digest), text, html: digestHtml(digest) }))
        : Promise.resolve({ result: "failed" as const, error: "Email is not configured on this server." })
      : Promise.resolve({ result: "not configured" as const }),
    webhook ? attempt(() => sendSlack(webhook, text)) : Promise.resolve({ result: "not configured" as const }),
  ]);

  const delivered = email.result === "sent" || slack.result === "sent";
  const errors = [email, slack].flatMap((c) => ("error" in c && c.error ? [c.error] : []));
  if (delivered && options.recordAsSent) {
    await markDigestSent(workspaceId);
    await recordAudit({ workspaceId, actor: { type: "system" }, action: "alerts.digest_sent", metadata: { email: email.result, slack: slack.result } });
  }
  return outcome(delivered ? "sent" : "failed", delivered && errors.length === 0 ? "Digest sent." : errors.join(" ") || "Digest sent.", email.result, slack.result);
}
