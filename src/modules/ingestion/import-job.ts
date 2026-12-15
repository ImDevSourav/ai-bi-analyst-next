import { recordAudit } from "@/server/audit";
import type { Actor } from "@/server/auth/context";

import { cleanAll, type RawTables } from "./clean";
import { FileFormatError, parseTabular } from "./files";
import { finishJob, loadStagedFiles, markRunning } from "./import-store";
import { ENTITIES, applyMapping, validateMapping } from "./mapping";
import { replaceWorkspaceData } from "./seed";

/** A problem the user can fix; its message is shown to them as is. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

const GENERIC_FAILURE = "Something went wrong while importing. Nothing was changed. Try again.";

async function readTables(workspaceId: string, jobId: string): Promise<RawTables> {
  const staged = await loadStagedFiles(workspaceId, jobId);
  if (!staged) throw new ImportError("The uploaded files are no longer available. Upload them again.");

  const tables = await Promise.all(
    ENTITIES.map(async (entity) => {
      const file = staged.files.find((f) => f.entity === entity);
      if (!file) throw new ImportError(`The ${entity} file is missing. Upload them again.`);
      const problems = validateMapping(entity, staged.mapping[entity], file.headers);
      if (problems.length > 0) throw new ImportError(problems[0]);
      const parsed = await parseTabular(file.content, file.filename);
      return [entity, applyMapping(entity, parsed.rows, staged.mapping[entity])] as const;
    }),
  );
  return Object.fromEntries(tables) as unknown as RawTables;
}

/**
 * Parse, clean and load one staged import. Runs after the upload response has been sent;
 * the status row is the only channel back to the user, so it never throws.
 */
export async function runImportJob(workspaceId: string, jobId: string, actor: Actor): Promise<void> {
  try {
    await markRunning(workspaceId, jobId, "reading");
    const raw = await readTables(workspaceId, jobId);

    await markRunning(workspaceId, jobId, "cleaning");
    const { clean, report } = cleanAll(raw);
    if (clean.orders.length === 0 || clean.orderItems.length === 0) {
      throw new ImportError(
        "No usable orders were left after cleaning. Check the column mapping and that IDs match across the files.",
      );
    }

    await markRunning(workspaceId, jobId, "loading");
    await replaceWorkspaceData(workspaceId, clean);

    await finishJob(workspaceId, jobId, { status: "completed", report });
    await recordAudit({ workspaceId, actor, action: "import.completed", target: jobId, metadata: { rows: report.rowsOut } });
  } catch (error) {
    const userFacing = error instanceof ImportError || error instanceof FileFormatError;
    if (!userFacing) console.error("import failed", jobId, error);
    const message = userFacing ? error.message : GENERIC_FAILURE;
    await finishJob(workspaceId, jobId, { status: "failed", error: message }).catch((e) =>
      console.error("could not record import failure", jobId, e),
    );
    await recordAudit({ workspaceId, actor, action: "import.failed", target: jobId, metadata: { reason: message } });
  }
}
