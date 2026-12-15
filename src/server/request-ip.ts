const MAX_IP_LENGTH = 64;

/**
 * Best-effort caller address for rate limiting public pages. Behind a trusted proxy (Vercel, a load
 * balancer) the first `x-forwarded-for` entry is the client; without one a caller can choose it,
 * so this is a fairness limit and not an authentication mechanism.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const value = forwarded || headers.get("x-real-ip")?.trim() || "unknown";
  return value.slice(0, MAX_IP_LENGTH);
}
