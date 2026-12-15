import { rateLimitResponse } from "@/server/rate-limit";

import { authenticateRequest, unauthorized, type RequestContext } from "./context";

const WINDOW_SECONDS = 60;

export type Guarded = { readonly context: RequestContext } | { readonly response: Response };

/**
 * Authenticate an API request (session cookie or bearer key) and apply a per-caller
 * rate limit. Returns either the caller's context or the response to send back.
 */
export async function guardRequest(request: Request, scope: string, limitPerMinute: number): Promise<Guarded> {
  const context = await authenticateRequest(request);
  if (!context) return { response: unauthorized() };

  const caller = context.actor.type === "user" ? `user:${context.actor.userId}` : `key:${context.actor.keyId}`;
  const limited = await rateLimitResponse({
    key: `${scope}:${caller}`,
    limit: limitPerMinute,
    windowSeconds: WINDOW_SECONDS,
  });
  return limited ? { response: limited } : { context };
}
