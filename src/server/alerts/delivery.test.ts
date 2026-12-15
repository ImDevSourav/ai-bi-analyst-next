import { describe, expect, test, vi } from "vitest";

import { DeliveryError, isSlackWebhook, sendEmail, sendSlack } from "./delivery";

const HOOK = "https://hooks.slack.com/services/T000/B000/SECRETPART";

const okFetch = () => vi.fn<typeof fetch>(async () => new Response("ok", { status: 200 }));

describe("isSlackWebhook", () => {
  test.each([
    [HOOK, true],
    ["http://hooks.slack.com/services/T/B/X", false],
    ["https://hooks.slack.com.evil.test/services/T/B/X", false],
    ["https://hooks.slack.com@evil.test/services/T/B/X", false],
    ["https://user:pw@hooks.slack.com/services/T/B/X", false],
    ["https://hooks.slack.com:8443/services/T/B/X", false],
    ["https://hooks.slack.com/api/chat.postMessage", false],
    ["https://evil.test/https://hooks.slack.com/services/T/B/X", false],
    ["http://169.254.169.254/latest/meta-data", false],
    ["http://localhost:3000/internal", false],
    ["not a url", false],
    ["", false],
  ])("%s -> %s", (url, expected) => {
    expect(isSlackWebhook(url)).toBe(expected);
  });
});

describe("sendSlack", () => {
  test("posts the text as JSON and refuses redirects", async () => {
    const fetchMock = okFetch();

    await sendSlack(HOOK, "hello", fetchMock);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(HOOK);
    expect(JSON.parse(String(init?.body))).toEqual({ text: "hello" });
    expect(init?.redirect).toBe("error");
  });

  test("never calls out for a URL that is not Slack", async () => {
    const fetchMock = okFetch();

    await expect(sendSlack("http://169.254.169.254/", "x", fetchMock)).rejects.toThrow(DeliveryError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("reports a refusal without echoing the webhook", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("no", { status: 404 }));

    const error = await sendSlack(HOOK, "x", fetchMock).catch((e: Error) => e);

    expect((error as Error).message).toMatch(/HTTP 404/);
    expect((error as Error).message).not.toContain("SECRETPART");
  });

  test("reports an unreachable Slack without echoing the webhook", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError(`fetch failed for ${HOOK}`);
    });

    const error = await sendSlack(HOOK, "x", fetchMock).catch((e: Error) => e);

    expect((error as Error).message).toBe("Slack could not be reached.");
  });
});

describe("sendEmail", () => {
  const email = { to: ["a@example.test"], subject: "Hi", text: "text", html: "<p>text</p>" };

  test("sends through Resend with the API key in a header", async () => {
    const fetchMock = okFetch();

    await sendEmail(email, fetchMock);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer re_test_key");
    expect(JSON.parse(String(init?.body))).toMatchObject({ from: "Digest <digest@example.test>", to: ["a@example.test"], subject: "Hi" });
  });

  test("reports a refusal with the status only", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("bad key re_test_key", { status: 403 }));

    const error = await sendEmail(email, fetchMock).catch((e: Error) => e);

    expect((error as Error).message).toMatch(/HTTP 403/);
    expect((error as Error).message).not.toContain("re_test_key");
  });
});
