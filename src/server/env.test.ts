import { afterEach, describe, expect, test, vi } from "vitest";

import { parseEnv } from "./env";

const VALID_URL = "postgres://postgres:postgres@localhost:5433/bi_analyst";

describe("parseEnv", () => {
  test("applies defaults when optional variables are missing", () => {
    const env = parseEnv({ DATABASE_URL: VALID_URL });

    expect(env.LLM_PROVIDER).toBe("gemini");
    expect(env.LLM_API_KEY).toBeUndefined();
  });

  test("throws a readable error when DATABASE_URL is missing", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  test("rejects an unknown LLM provider", () => {
    expect(() =>
      parseEnv({ DATABASE_URL: VALID_URL, LLM_PROVIDER: "nope" }),
    ).toThrow(/LLM_PROVIDER/);
  });

  test("returns a frozen object so config cannot be mutated", () => {
    const env = parseEnv({ DATABASE_URL: VALID_URL });

    expect(Object.isFrozen(env)).toBe(true);
  });
});

describe("getEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  test("reads process.env once and returns the cached result", async () => {
    vi.stubEnv("DATABASE_URL", VALID_URL);
    const { getEnv } = await import("./env");

    const first = getEnv();
    vi.stubEnv("DATABASE_URL", "postgres://other:other@localhost:1/other");

    expect(getEnv()).toBe(first);
    expect(first.DATABASE_URL).toBe(VALID_URL);
  });
});
