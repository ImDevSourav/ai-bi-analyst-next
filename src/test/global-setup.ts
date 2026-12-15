import { eq } from "drizzle-orm";

import { seedFromDirectory } from "../modules/ingestion/seed";
import { closeDb, getRawDb } from "../server/db/client";
import { organization } from "../server/db/schema";
import { EVAL_WORKSPACE_ID, IMPORT_API_WORKSPACE_ID, IMPORT_JOB_WORKSPACE_ID, OTHER_WORKSPACE_ID, TEST_WORKSPACE_ID } from "./workspaces";

async function ensureWorkspace(id: string, slug: string): Promise<void> {
  const db = getRawDb();
  const [existing] = await db.select({ id: organization.id }).from(organization).where(eq(organization.id, id));
  if (!existing) await db.insert(organization).values({ id, name: slug, slug, createdAt: new Date() });
}

/** Seed the sample dataset into a test workspace, and an empty second workspace for isolation tests. */
export default async function setup(): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  await ensureWorkspace(TEST_WORKSPACE_ID, "test-workspace");
  await ensureWorkspace(OTHER_WORKSPACE_ID, "other-workspace");
  await ensureWorkspace(IMPORT_JOB_WORKSPACE_ID, "import-job-workspace");
  await ensureWorkspace(IMPORT_API_WORKSPACE_ID, "import-api-workspace");
  await ensureWorkspace(EVAL_WORKSPACE_ID, "eval-workspace");
  await seedFromDirectory(TEST_WORKSPACE_ID);
  await closeDb();
}
