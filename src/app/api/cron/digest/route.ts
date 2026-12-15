import { sendDigest } from "@/modules/alerts/send";
import { workspacesDueForDigest } from "@/server/alerts/settings";
import { getEnv } from "@/server/env";
import { safeEqual } from "@/server/safe-equal";

/**
 * Called by the scheduler (see vercel.json) with `Authorization: Bearer $CRON_SECRET`.
 * Sends the weekly digest to every workspace that has it switched on and is due.
 */
export async function GET(request: Request): Promise<Response> {
  const { CRON_SECRET } = getEnv();
  if (!CRON_SECRET) return Response.json({ error: "scheduled digests are not configured on this server" }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${CRON_SECRET}`)) {
    return Response.json({ error: "authentication required" }, { status: 401 });
  }

  const due = await workspacesDueForDigest();
  const counts = { sent: 0, skipped: 0, failed: 0 };
  for (const workspaceId of due) {
    try {
      const outcome = await sendDigest(workspaceId, { recordAsSent: true });
      counts[outcome.status] += 1;
    } catch (error) {
      counts.failed += 1;
      console.error("digest failed", workspaceId, error instanceof Error ? error.message : error);
    }
  }
  return Response.json({ due: due.length, ...counts });
}
