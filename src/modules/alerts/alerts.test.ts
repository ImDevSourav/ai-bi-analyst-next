import { eq } from "drizzle-orm";
import { afterEach, describe, expect, test, vi } from "vitest";

import { GET as cronDigest } from "@/app/api/cron/digest/route";
import { DIGEST_INTERVAL_DAYS, InvalidWebhookError, deleteAlertSettings, getAlertSettings, getSlackWebhook, parseRecipients, saveAlertSettings, workspacesDueForDigest } from "@/server/alerts/settings";
import { getRawDb, runWithWorkspace } from "@/server/db/client";
import { alertSettings } from "@/server/db/schema";

import { describeWithDb } from "../../test/db";
import { TEST_WORKSPACE_ID } from "../../test/workspaces";
import { buildDigest, digestHtml, digestText, type Digest } from "./digest";
import { sendDigest } from "./send";

const HOOK = "https://hooks.slack.com/services/T000/B000/SECRETPART";
const CRON = "test-cron-secret-0123456789";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseRecipients", () => {
  test("splits, lowercases and removes duplicates", () => {
    expect(parseRecipients("A@x.test, b@y.test\n a@x.test;c@z.test")).toEqual({ ok: true, value: ["a@x.test", "b@y.test", "c@z.test"] });
  });

  test.each(["not-an-email", "a@x.test, nope", "a@@x.test"])("rejects %j", (input) => {
    expect(parseRecipients(input).ok).toBe(false);
  });

  test("names the address that is wrong", () => {
    expect(parseRecipients("a@x.test, nope")).toEqual({ ok: false, error: '"nope" is not a valid email address.' });
  });

  test("allows at most ten", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `u${i}@x.test`).join(",");

    expect(parseRecipients(eleven)).toMatchObject({ ok: false, error: expect.stringMatching(/at most 10/) });
  });

  test("an empty list is valid (digest by Slack only)", () => {
    expect(parseRecipients("  ")).toEqual({ ok: true, value: [] });
  });
});

const DIGEST: Digest = {
  period: { start: "2026-10-25", end: "2026-10-31" },
  previous: { start: "2026-10-18", end: "2026-10-24" },
  revenue: { current: 1200.5, previous: 1000, changePct: 20.1 },
  orders: { current: 10, previous: 0, changePct: null },
  topCategories: [{ category: "<script>alert(1)</script>", revenue: 500, orders: 3, unitsSold: 4, share: 41.6 } as never],
  anomalies: [{ date: "2026-10-28", value: 3000, expected: 1000, score: 9, direction: "spike" }],
};

describe("digest rendering", () => {
  test("text states the change, the previous value and unusual days", () => {
    const text = digestText(DIGEST);

    expect(text).toContain("Revenue: 1,200.50 (up 20.1% on the previous 7 days, was 1,000.00)");
    expect(text).toContain("no earlier week to compare with");
    expect(text).toContain("- 2026-10-28: revenue 3,000.00 against about 1,000.00 for that weekday (spike)");
  });

  test("html escapes values that came from imported data", () => {
    const html = digestHtml(DIGEST);

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  test("says so when nothing was unusual", () => {
    expect(digestText({ ...DIGEST, anomalies: [] })).toContain("No unusual days this week.");
  });
});

describeWithDb("alert settings", () => {
  afterEach(async () => {
    await deleteAlertSettings(TEST_WORKSPACE_ID);
  });

  test("starts empty and saves recipients", async () => {
    expect(await getAlertSettings(TEST_WORKSPACE_ID)).toMatchObject({ enabled: false, recipients: [], hasSlackWebhook: false });

    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: ["a@x.test"] });

    expect(await getAlertSettings(TEST_WORKSPACE_ID)).toMatchObject({ enabled: true, recipients: ["a@x.test"], hasSlackWebhook: false });
  });

  test("stores the webhook encrypted and never returns it in the settings view", async () => {
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: [], slackWebhook: HOOK });

    const [raw] = await getRawDb().select().from(alertSettings).where(eq(alertSettings.workspaceId, TEST_WORKSPACE_ID));
    expect(raw.slackWebhookEncrypted).not.toContain("SECRETPART");
    expect(JSON.stringify(await getAlertSettings(TEST_WORKSPACE_ID))).not.toContain("SECRETPART");
    expect(await getSlackWebhook(TEST_WORKSPACE_ID)).toBe(HOOK);
  });

  test("leaving the webhook out keeps it, null removes it", async () => {
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: [], slackWebhook: HOOK });
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: false, recipients: ["b@x.test"] });
    expect(await getSlackWebhook(TEST_WORKSPACE_ID)).toBe(HOOK);

    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: false, recipients: [], slackWebhook: null });
    expect(await getSlackWebhook(TEST_WORKSPACE_ID)).toBeNull();
  });

  test("refuses a webhook that is not Slack's", async () => {
    await expect(saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: [], slackWebhook: "http://localhost/x" })).rejects.toThrow(InvalidWebhookError);
  });

  test("a workspace is due when enabled and not sent this week", async () => {
    const now = new Date("2026-11-02T08:00:00Z");
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: ["a@x.test"] });
    expect(await workspacesDueForDigest(now)).toContain(TEST_WORKSPACE_ID);

    await getRawDb().update(alertSettings).set({ lastDigestAt: new Date(now.getTime() - 86_400_000) }).where(eq(alertSettings.workspaceId, TEST_WORKSPACE_ID));
    expect(await workspacesDueForDigest(now)).not.toContain(TEST_WORKSPACE_ID);

    await getRawDb().update(alertSettings).set({ lastDigestAt: new Date(now.getTime() - (DIGEST_INTERVAL_DAYS + 1) * 86_400_000) }).where(eq(alertSettings.workspaceId, TEST_WORKSPACE_ID));
    expect(await workspacesDueForDigest(now)).toContain(TEST_WORKSPACE_ID);
  });

  test("a disabled workspace is never due", async () => {
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: false, recipients: ["a@x.test"] });

    expect(await workspacesDueForDigest()).not.toContain(TEST_WORKSPACE_ID);
  });
});

describeWithDb("digest and delivery", () => {
  afterEach(async () => {
    await deleteAlertSettings(TEST_WORKSPACE_ID);
  });

  const stubFetch = (status = 200) => {
    const mock = vi.fn<typeof fetch>(async () => new Response("ok", { status }));
    vi.stubGlobal("fetch", mock);
    return mock;
  };

  test("builds a digest for the last seven days of data", async () => {
    const digest = await runWithWorkspace(TEST_WORKSPACE_ID, buildDigest);

    expect(digest?.period.end).toBe("2026-10-31");
    expect(digest?.period.start).toBe("2026-10-25");
    expect(digest?.previous).toEqual({ start: "2026-10-18", end: "2026-10-24" });
    expect(digest?.revenue.current).toBeGreaterThan(0);
  });

  test("sends to email and Slack, and records the week as sent", async () => {
    const fetchMock = stubFetch();
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: ["a@x.test"], slackWebhook: HOOK });

    const outcome = await sendDigest(TEST_WORKSPACE_ID, { recordAsSent: true });

    expect(outcome).toMatchObject({ status: "sent", email: "sent", slack: "sent" });
    expect(fetchMock.mock.calls.map(([url]) => String(url)).sort()).toEqual(["https://api.resend.com/emails", HOOK]);
    expect((await getAlertSettings(TEST_WORKSPACE_ID)).lastDigestAt).not.toBeNull();
  });

  test("a failing channel does not block the other, and the error hides the webhook", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (url) => new Response("x", { status: String(url).includes("slack") ? 500 : 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: ["a@x.test"], slackWebhook: HOOK });

    const outcome = await sendDigest(TEST_WORKSPACE_ID, { recordAsSent: true });

    expect(outcome).toMatchObject({ status: "sent", email: "sent", slack: "failed" });
    expect(outcome.detail).not.toContain("SECRETPART");
  });

  test("when every channel fails the week is not recorded as sent", async () => {
    stubFetch(500);
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: [], slackWebhook: HOOK });

    const outcome = await sendDigest(TEST_WORKSPACE_ID, { recordAsSent: true });

    expect(outcome.status).toBe("failed");
    expect((await getAlertSettings(TEST_WORKSPACE_ID)).lastDigestAt).toBeNull();
  });

  test("a test digest leaves the schedule alone", async () => {
    stubFetch();
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: [], slackWebhook: HOOK });

    await sendDigest(TEST_WORKSPACE_ID, { recordAsSent: false });

    expect((await getAlertSettings(TEST_WORKSPACE_ID)).lastDigestAt).toBeNull();
  });

  test("skips a workspace with nowhere to send", async () => {
    const fetchMock = stubFetch();

    expect(await sendDigest(TEST_WORKSPACE_ID, { recordAsSent: true })).toMatchObject({ status: "skipped" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describeWithDb("cron endpoint", () => {
  afterEach(async () => {
    await deleteAlertSettings(TEST_WORKSPACE_ID);
  });

  const call = (authorization?: string) =>
    cronDigest(new Request("http://localhost/api/cron/digest", { headers: authorization ? { authorization } : {} }));

  test.each([undefined, "Bearer wrong", "test-cron-secret-0123456789", "Basic dGVzdA=="])("rejects the credential %j", async (header) => {
    expect((await call(header)).status).toBe(401);
  });

  test("sends due digests once a week", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await saveAlertSettings(TEST_WORKSPACE_ID, { enabled: true, recipients: [], slackWebhook: HOOK });

    const first = await (await call(`Bearer ${CRON}`)).json();
    const second = await (await call(`Bearer ${CRON}`)).json();

    expect(first).toMatchObject({ sent: 1, failed: 0 });
    expect(second.due).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
