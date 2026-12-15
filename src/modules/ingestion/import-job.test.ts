import { afterAll, describe, expect, test } from "vitest";

import { MESSY_FILES, MESSY_MAPPING } from "../../test/import-fixtures";
import { IMPORT_JOB_WORKSPACE_ID, TEST_WORKSPACE_ID } from "../../test/workspaces";
import { salesSummary } from "@/modules/analytics";
import { closeDb, runWithWorkspace } from "@/server/db/client";
import { runImportJob } from "./import-job";
import { ImportConflictError, createJob, getJob, queueJob, stagedHeaders, type StagedFile } from "./import-store";
import { ENTITIES, type ImportMapping } from "./mapping";
import { parseTabular } from "./files";
import { replaceWorkspaceData } from "./seed";

const ACTOR = { type: "api-key", keyId: "test" } as const;
const EMPTY = { customers: [], products: [], orders: [], orderItems: [] };

async function stage(files: Record<string, string>): Promise<StagedFile[]> {
  return Promise.all(
    ENTITIES.map(async (entity) => {
      const content = Buffer.from(files[entity]);
      const table = await parseTabular(content, `${entity}.csv`);
      return { entity, filename: `${entity}.csv`, content, headers: table.headers, rowCount: table.rows.length };
    }),
  );
}

/** Valid on its face, but the dates column holds order numbers, so no order survives cleaning. */
const swappedOrderColumns = (): ImportMapping => ({
  ...MESSY_MAPPING,
  orders: { ...MESSY_MAPPING.orders, order_id: "Placed On", order_date: "Order No" },
});

async function runImport(mapping: ImportMapping, files: Record<string, string> = MESSY_FILES) {
  const jobId = await createJob(IMPORT_JOB_WORKSPACE_ID, null, await stage(files));
  await queueJob(IMPORT_JOB_WORKSPACE_ID, jobId, mapping);
  await runImportJob(IMPORT_JOB_WORKSPACE_ID, jobId, ACTOR);
  return { jobId, job: await getJob(IMPORT_JOB_WORKSPACE_ID, jobId) };
}

describe.skipIf(!process.env.DATABASE_URL)("import job", () => {
  afterAll(async () => {
    await replaceWorkspaceData(IMPORT_JOB_WORKSPACE_ID, EMPTY);
    await closeDb();
  });

  test("cleans a messy upload with a custom mapping and loads only that workspace", async () => {
    const before = await runWithWorkspace(TEST_WORKSPACE_ID, () => salesSummary());

    const { job } = await runImport(MESSY_MAPPING);

    expect(job?.status).toBe("completed");
    expect(job?.report?.rowsOut).toEqual({ customers: 2, products: 3, orders: 2, order_items: 3 });
    expect(job?.report?.fixes).toMatchObject({
      customers_duplicate_rows: 1,
      customers_bad_signup_date: 1,
      orders_bad_status: 1,
      orders_unknown_customer: 1,
      items_bad_quantity: 1,
      items_unknown_order: 1,
      items_missing_unit_price: 1,
      products_missing_price: 1,
    });
    const summary = await runWithWorkspace(IMPORT_JOB_WORKSPACE_ID, () => salesSummary());
    expect(summary).toMatchObject({ orders: 2, unitsSold: 6 });
    expect(await runWithWorkspace(TEST_WORKSPACE_ID, () => salesSummary())).toEqual(before);
  });

  test("deletes the uploaded files once the job is done", async () => {
    const { jobId } = await runImport(MESSY_MAPPING);

    expect(await stagedHeaders(IMPORT_JOB_WORKSPACE_ID, jobId)).toBeNull();
  });

  test("a mapping that points at the wrong columns fails with a message the user can act on", async () => {
    const wrong = swappedOrderColumns();

    const { job } = await runImport(wrong);

    expect(job?.status).toBe("failed");
    expect(job?.error).toMatch(/No usable orders/);
  });

  test("a failed import leaves the workspace's existing data untouched", async () => {
    await runImport(MESSY_MAPPING);
    const wrong = swappedOrderColumns();

    await runImport(wrong);

    expect(await runWithWorkspace(IMPORT_JOB_WORKSPACE_ID, () => salesSummary())).toMatchObject({ orders: 2 });
  });

  test("only one import can run per workspace, and an upload cannot be started twice", async () => {
    const first = await createJob(IMPORT_JOB_WORKSPACE_ID, null, await stage(MESSY_FILES));
    const second = await createJob(IMPORT_JOB_WORKSPACE_ID, null, await stage(MESSY_FILES));
    await queueJob(IMPORT_JOB_WORKSPACE_ID, first, MESSY_MAPPING);

    await expect(queueJob(IMPORT_JOB_WORKSPACE_ID, second, MESSY_MAPPING)).rejects.toThrow(ImportConflictError);
    await expect(queueJob(IMPORT_JOB_WORKSPACE_ID, first, MESSY_MAPPING)).rejects.toThrow(ImportConflictError);
    await runImportJob(IMPORT_JOB_WORKSPACE_ID, first, ACTOR);
  });

  test("another workspace cannot see or start this workspace's upload", async () => {
    const jobId = await createJob(IMPORT_JOB_WORKSPACE_ID, null, await stage(MESSY_FILES));

    expect(await getJob(TEST_WORKSPACE_ID, jobId)).toBeNull();
    expect(await stagedHeaders(TEST_WORKSPACE_ID, jobId)).toBeNull();
    await expect(queueJob(TEST_WORKSPACE_ID, jobId, MESSY_MAPPING)).rejects.toThrow(ImportConflictError);
  });
});
