import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { withWorkspaceTx } from "@/server/db/client";
import { importFiles, importJobs, type ImportStatus } from "@/server/db/schema";

import type { QualityReport } from "./clean";
import type { Entity, ImportMapping } from "./mapping";

const STALE_JOB_MINUTES = 15;
const RECENT_JOBS_LIMIT = 10;

export class ImportConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportConflictError";
  }
}

export interface StagedFile {
  readonly entity: Entity;
  readonly filename: string;
  readonly content: Buffer;
  readonly headers: string[];
  readonly rowCount: number;
}

export interface ImportJobView {
  id: string;
  status: ImportStatus;
  stage: string | null;
  report: QualityReport | null;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}

type JobRow = typeof importJobs.$inferSelect;

const toView = (row: JobRow): ImportJobView => ({
  id: row.id,
  status: row.status as ImportStatus,
  stage: row.stage,
  report: (row.report as QualityReport | null) ?? null,
  error: row.error,
  createdAt: row.createdAt,
  finishedAt: row.finishedAt,
});

export async function createJob(workspaceId: string, createdBy: string | null, files: readonly StagedFile[]): Promise<string> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const [job] = await tx.insert(importJobs).values({ workspaceId, createdBy }).returning({ id: importJobs.id });
    await tx.insert(importFiles).values(files.map((f) => ({ ...f, workspaceId, jobId: job.id })));
    return job.id;
  });
}

export async function getJob(workspaceId: string, jobId: string): Promise<ImportJobView | null> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const [row] = await tx.select().from(importJobs).where(eq(importJobs.id, jobId));
    return row ? toView(row) : null;
  });
}

export async function listJobs(workspaceId: string): Promise<ImportJobView[]> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const rows = await tx.select().from(importJobs).orderBy(desc(importJobs.createdAt)).limit(RECENT_JOBS_LIMIT);
    return rows.map(toView);
  });
}

/** Column headers of the staged files, for validating a mapping. */
export async function stagedHeaders(workspaceId: string, jobId: string): Promise<Record<string, string[]> | null> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const rows = await tx
      .select({ entity: importFiles.entity, headers: importFiles.headers })
      .from(importFiles)
      .where(eq(importFiles.jobId, jobId));
    return rows.length === 0 ? null : Object.fromEntries(rows.map((r) => [r.entity, r.headers]));
  });
}

/** Moves an uploaded job to the queue. Only one import runs per workspace at a time. */
export async function queueJob(workspaceId: string, jobId: string, mapping: ImportMapping): Promise<void> {
  await withWorkspaceTx(workspaceId, async (tx) => {
    // A crashed server must not block the workspace forever.
    await tx
      .update(importJobs)
      .set({ status: "failed", error: "The import timed out. Upload the files again.", finishedAt: new Date() })
      .where(
        and(
          inArray(importJobs.status, ["queued", "running"]),
          sql`${importJobs.createdAt} < now() - make_interval(mins => ${STALE_JOB_MINUTES})`,
        ),
      );

    const [active] = await tx
      .select({ id: importJobs.id })
      .from(importJobs)
      .where(inArray(importJobs.status, ["queued", "running"]))
      .limit(1);
    if (active) throw new ImportConflictError("Another import is still running in this workspace");

    const queued = await tx
      .update(importJobs)
      .set({ status: "queued", mapping })
      .where(and(eq(importJobs.id, jobId), eq(importJobs.status, "uploaded")))
      .returning({ id: importJobs.id });
    if (queued.length === 0) throw new ImportConflictError("This upload was already started");
  });
}

export async function markRunning(workspaceId: string, jobId: string, stage: string): Promise<void> {
  await withWorkspaceTx(workspaceId, (tx) =>
    tx
      .update(importJobs)
      .set({ status: "running", stage, startedAt: sql`coalesce(${importJobs.startedAt}, now())` })
      .where(eq(importJobs.id, jobId)),
  );
}

export async function loadStagedFiles(
  workspaceId: string,
  jobId: string,
): Promise<{ mapping: ImportMapping; files: StagedFile[] } | null> {
  return withWorkspaceTx(workspaceId, async (tx) => {
    const [job] = await tx.select({ mapping: importJobs.mapping }).from(importJobs).where(eq(importJobs.id, jobId));
    if (!job?.mapping) return null;
    const rows = await tx.select().from(importFiles).where(eq(importFiles.jobId, jobId));
    return {
      mapping: job.mapping,
      files: rows.map((r) => ({
        entity: r.entity as Entity,
        filename: r.filename,
        content: Buffer.from(r.content),
        headers: r.headers,
        rowCount: r.rowCount,
      })),
    };
  });
}

/** Finish the job and delete the uploaded bytes: only the report is kept. */
export async function finishJob(
  workspaceId: string,
  jobId: string,
  outcome: { status: "completed"; report: QualityReport } | { status: "failed"; error: string },
): Promise<void> {
  await withWorkspaceTx(workspaceId, async (tx) => {
    await tx
      .update(importJobs)
      .set({
        status: outcome.status,
        stage: null,
        report: outcome.status === "completed" ? (outcome.report as unknown as Record<string, unknown>) : null,
        error: outcome.status === "failed" ? outcome.error : null,
        finishedAt: new Date(),
      })
      .where(eq(importJobs.id, jobId));
    await tx.delete(importFiles).where(eq(importFiles.jobId, jobId));
  });
}
