import { getEnv } from "@/server/env";

const SLACK_HOST = "hooks.slack.com";
const REQUEST_TIMEOUT_MS = 10_000;
const RESEND_URL = "https://api.resend.com/emails";

export class DeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryError";
  }
}

type Fetch = typeof fetch;

/** Only Slack's own incoming-webhook host is accepted, so a stored URL can never point at an internal service. */
export function isSlackWebhook(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === SLACK_HOST && url.pathname.startsWith("/services/") && url.username === "" && url.port === "";
  } catch {
    return false;
  }
}

export async function sendSlack(webhookUrl: string, text: string, fetchImpl: Fetch = fetch): Promise<void> {
  if (!isSlackWebhook(webhookUrl)) throw new DeliveryError("The Slack webhook must be an https://hooks.slack.com/services/… URL.");
  const response = await fetchImpl(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => {
    throw new DeliveryError("Slack could not be reached.");
  });
  if (!response.ok) throw new DeliveryError(`Slack refused the message (HTTP ${response.status}). Check the webhook.`);
}

export interface Email {
  readonly to: readonly string[];
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export function emailConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export async function sendEmail(email: Email, fetchImpl: Fetch = fetch): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM } = getEnv();
  if (!RESEND_API_KEY || !EMAIL_FROM) throw new DeliveryError("Email is not configured on this server (RESEND_API_KEY and EMAIL_FROM).");
  const response = await fetchImpl(RESEND_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to: email.to, subject: email.subject, text: email.text, html: email.html }),
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => {
    throw new DeliveryError("The email service could not be reached.");
  });
  if (!response.ok) throw new DeliveryError(`The email service refused the message (HTTP ${response.status}).`);
}
