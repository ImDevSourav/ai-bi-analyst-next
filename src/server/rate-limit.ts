import { sql } from "drizzle-orm";

import { getRawDb } from "@/server/db/client";

export interface RateLimitRule {
  /** What is being limited, e.g. `chat:<userId>`. */
  readonly key: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
}

/**
 * Fixed-window counter kept in Postgres, so it is shared by every server instance
 * and needs no extra service. One upsert per request.
 */
export async function consumeRateLimit(rule: RateLimitRule): Promise<RateLimitResult> {
  const { key, limit, windowSeconds } = rule;
  const [row] = Array.from(
    await getRawDb().execute<{ count: number; window_end_epoch: number; now_epoch: number }>(sql`
      with current_window as (
        select to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}::int) * ${windowSeconds}::int) as start
      ),
      bumped as (
        insert into rate_limits (key, window_start, count)
        select ${key}, start, 1 from current_window
        on conflict (key, window_start) do update set count = rate_limits.count + 1
        returning count, window_start
      )
      select bumped.count::int as count,
             extract(epoch from bumped.window_start)::float8 + ${windowSeconds}::int as window_end_epoch,
             extract(epoch from now())::float8 as now_epoch
      from bumped`),
  );

  if (row.count === 1) {
    // First hit of a new window: drop this key's expired windows.
    await getRawDb().execute(sql`delete from rate_limits where key = ${key} and window_start < now() - make_interval(secs => ${windowSeconds}::int * 2)`);
  }

  return {
    allowed: row.count <= limit,
    limit,
    remaining: Math.max(0, limit - row.count),
    retryAfterSeconds: Math.max(1, Math.ceil(row.window_end_epoch - row.now_epoch)),
  };
}

/** A ready-made 429 response, or null when the request may proceed. */
export async function rateLimitResponse(rule: RateLimitRule): Promise<Response | null> {
  const result = await consumeRateLimit(rule);
  if (result.allowed) return null;
  return Response.json(
    { error: "rate limit exceeded", retry_after_seconds: result.retryAfterSeconds },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
      },
    },
  );
}
