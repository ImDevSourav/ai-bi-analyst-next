import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, test } from "vitest";

import { closeDb } from "@/server/db/client";
import { consumeRateLimit, rateLimitResponse } from "./rate-limit";

describe.skipIf(!process.env.DATABASE_URL)("rate limit", () => {
  afterAll(async () => {
    await closeDb();
  });

  const rule = (limit: number) => ({ key: `test:${randomUUID()}`, limit, windowSeconds: 60 });

  test("allows requests up to the limit and then blocks", async () => {
    const r = rule(3);

    const results = [];
    for (let i = 0; i < 5; i++) results.push(await consumeRateLimit(r));

    expect(results.map((x) => x.allowed)).toEqual([true, true, true, false, false]);
    expect(results.map((x) => x.remaining)).toEqual([2, 1, 0, 0, 0]);
  });

  test("tells the caller how long to wait", async () => {
    const r = rule(1);
    await consumeRateLimit(r);

    const blocked = await consumeRateLimit(r);

    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  test("callers are limited independently", async () => {
    const a = rule(1);
    const b = rule(1);
    await consumeRateLimit(a);
    await consumeRateLimit(a);

    expect((await consumeRateLimit(b)).allowed).toBe(true);
  });

  test("counts concurrent requests exactly", async () => {
    const r = rule(5);

    const results = await Promise.all(Array.from({ length: 12 }, () => consumeRateLimit(r)));

    expect(results.filter((x) => x.allowed)).toHaveLength(5);
  });

  test("produces a 429 response with Retry-After once exceeded", async () => {
    const r = rule(1);
    expect(await rateLimitResponse(r)).toBeNull();

    const response = await rateLimitResponse(r);

    expect(response?.status).toBe(429);
    expect(response?.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await response?.json()).toMatchObject({ error: "rate limit exceeded" });
  });
});
