import { after } from "next/server";
import { z } from "zod";

import { runImportJob } from "@/modules/ingestion/import-job";
import { ImportConflictError, getJob, queueJob, stagedHeaders } from "@/modules/ingestion/import-store";
import { ENTITIES, validateMapping, type ImportMapping } from "@/modules/ingestion/mapping";
import { recordAudit } from "@/server/audit";
import { guardRequest } from "@/server/auth/api-guard";
import { forbidden } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

const STARTS_PER_MINUTE = 10;

const mappingSchema = z.object({
  mapping: z.object(
    Object.fromEntries(ENTITIES.map((e) => [e, z.record(z.string(), z.string().nullable())])) as Record<
      (typeof ENTITIES)[number],
      z.ZodRecord<z.ZodString, z.ZodNullable<z.ZodString>>
    >,
  ),
});

/** Confirms the column mapping and queues the import; the work continues after this response. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const guarded = await guardRequest(request, "import-start", STARTS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;
  const { context } = guarded;
  if (!can(context.role, "data:import")) return forbidden();

  const id = z.uuid().safeParse((await params).id);
  const body = mappingSchema.safeParse(await request.json().catch(() => null));
  if (!id.success) return Response.json({ error: "import not found" }, { status: 404 });
  if (!body.success) return Response.json({ error: "body must be { mapping }" }, { status: 400 });

  const job = await getJob(context.workspaceId, id.data);
  if (!job) return Response.json({ error: "import not found" }, { status: 404 });
  if (job.status !== "uploaded") return Response.json({ error: "This upload was already started" }, { status: 409 });

  const headers = await stagedHeaders(context.workspaceId, id.data);
  if (!headers) return Response.json({ error: "The uploaded files are no longer available" }, { status: 410 });

  const mapping = body.data.mapping as ImportMapping;
  const problems = ENTITIES.flatMap((entity) => validateMapping(entity, mapping[entity], headers[entity] ?? []));
  if (problems.length > 0) return Response.json({ error: problems[0], problems }, { status: 422 });

  try {
    await queueJob(context.workspaceId, id.data, mapping);
  } catch (error) {
    if (error instanceof ImportConflictError) return Response.json({ error: error.message }, { status: 409 });
    throw error;
  }

  await recordAudit({ workspaceId: context.workspaceId, actor: context.actor, action: "import.started", target: id.data });
  // Keep working after the response is sent; the UI follows progress through GET /api/imports/:id.
  after(() => runImportJob(context.workspaceId, id.data, context.actor));
  return Response.json({ id: id.data, status: "queued" }, { status: 202 });
}
