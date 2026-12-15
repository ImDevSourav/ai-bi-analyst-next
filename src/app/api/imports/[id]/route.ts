import { z } from "zod";

import { getJob } from "@/modules/ingestion/import-store";
import { guardRequest } from "@/server/auth/api-guard";
import { forbidden } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

const POLLS_PER_MINUTE = 120;

/** Status of one import, polled by the UI while it runs. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const guarded = await guardRequest(request, "import-status", POLLS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;
  if (!can(guarded.context.role, "data:import")) return forbidden();

  const id = z.uuid().safeParse((await params).id);
  const job = id.success ? await getJob(guarded.context.workspaceId, id.data) : null;
  return job ? Response.json(job) : Response.json({ error: "import not found" }, { status: 404 });
}
