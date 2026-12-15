import { describe, expect, test } from "vitest";

import { seal, unseal } from "./secret-box";

const SECRET = "a-test-secret-that-is-at-least-32-characters-long";
const WEBHOOK = "https://hooks.slack.com/services/T000/B000/XXXX";

describe("secret box", () => {
  test("round-trips a credential", () => {
    expect(unseal(seal(WEBHOOK, SECRET), SECRET)).toBe(WEBHOOK);
  });

  test("never stores the plaintext and uses a fresh nonce each time", () => {
    const first = seal(WEBHOOK, SECRET);
    const second = seal(WEBHOOK, SECRET);

    expect(first).not.toContain("slack");
    expect(first).not.toBe(second);
  });

  test("rejects a tampered value", () => {
    const [iv, tag, body] = seal(WEBHOOK, SECRET).split(".");
    const flipped = `${body.slice(0, -2)}${body.endsWith("A") ? "B" : "A"}${body.slice(-1)}`;

    expect(() => unseal([iv, tag, flipped].join("."), SECRET)).toThrow();
  });

  test("rejects the wrong secret", () => {
    expect(() => unseal(seal(WEBHOOK, SECRET), `${SECRET}-other`)).toThrow();
  });

  test.each(["", "abc", "a.b"])("rejects the malformed value %j", (value) => {
    expect(() => unseal(value, SECRET)).toThrow();
  });

  test("refuses a short secret", () => {
    expect(() => seal(WEBHOOK, "short")).toThrow(/at least 32/);
  });
});
