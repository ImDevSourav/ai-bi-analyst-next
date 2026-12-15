import { ENTITIES, ENTITY_LABELS, suggestMapping } from "@/modules/ingestion/mapping";
import { FileFormatError, MAX_FILE_BYTES, parseTabular } from "@/modules/ingestion/files";
import { createJob, listJobs, type StagedFile } from "@/modules/ingestion/import-store";
import { guardRequest } from "@/server/auth/api-guard";
import { forbidden } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

const IMPORT_REQUESTS_PER_MINUTE = 10;
const SAMPLE_ROWS = 5;

/** Upload the four files; returns a preview and a suggested column mapping for each. */
export async function POST(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, "imports", IMPORT_REQUESTS_PER_MINUTE);
  if ("response" in guarded) return guarded.response;
  const { context } = guarded;
  if (!can(context.role, "data:import")) return forbidden();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "send the files as multipart form data" }, { status: 400 });
  }

  const files = ENTITIES.map((entity) => ({ entity, file: form.get(entity) }));
  const missing = files.filter((f) => !(f.file instanceof File)).map((f) => ENTITY_LABELS[f.entity]);
  if (missing.length > 0) {
    return Response.json({ error: `Add a file for: ${missing.join(", ")}` }, { status: 422 });
  }

  const staged: StagedFile[] = [];
  const previews = [];
  for (const { entity, file } of files) {
    const upload = file as File;
    if (upload.size > MAX_FILE_BYTES) {
      return Response.json({ error: `${ENTITY_LABELS[entity]}: the file is larger than 10 MB` }, { status: 422 });
    }
    try {
      const content = Buffer.from(await upload.arrayBuffer());
      const table = await parseTabular(content, upload.name);
      staged.push({ entity, filename: upload.name, content, headers: table.headers, rowCount: table.rows.length });
      previews.push({
        entity,
        label: ENTITY_LABELS[entity],
        filename: upload.name,
        rowCount: table.rows.length,
        headers: table.headers,
        sample: table.rows.slice(0, SAMPLE_ROWS).map((row) => table.headers.map((h) => row[h] ?? "")),
        suggestedMapping: suggestMapping(entity, table.headers),
      });
    } catch (error) {
      if (error instanceof FileFormatError) {
        return Response.json({ error: `${ENTITY_LABELS[entity]}: ${error.message}` }, { status: 422 });
      }
      throw error;
    }
  }

  const createdBy = context.actor.type === "user" ? context.actor.userId : null;
  const id = await createJob(context.workspaceId, createdBy, staged);
  return Response.json({ id, files: previews }, { status: 201 });
}

export async function GET(request: Request): Promise<Response> {
  const guarded = await guardRequest(request, "imports", IMPORT_REQUESTS_PER_MINUTE * 6);
  if ("response" in guarded) return guarded.response;
  if (!can(guarded.context.role, "data:import")) return forbidden();
  return Response.json({ imports: await listJobs(guarded.context.workspaceId) });
}
