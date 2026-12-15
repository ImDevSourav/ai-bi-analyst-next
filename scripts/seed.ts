import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { seedFromDirectory } from "../src/modules/ingestion/seed";
import { closeDb, getRawDb } from "../src/server/db/client";
import { organization } from "../src/server/db/schema";

const SAMPLE_SLUG = "sample-data";

/** Dev convenience: a workspace with the sample dataset, not owned by any user. */
async function main(): Promise<void> {
  const db = getRawDb();
  const [existing] = await db.select().from(organization).where(eq(organization.slug, SAMPLE_SLUG));
  const workspaceId = existing?.id ?? randomUUID();
  if (!existing) {
    await db.insert(organization).values({
      id: workspaceId,
      name: "Sample data",
      slug: SAMPLE_SLUG,
      createdAt: new Date(),
    });
  }
  const report = await seedFromDirectory(workspaceId);
  process.stdout.write(`${JSON.stringify({ workspaceId, report }, null, 2)}\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`seed failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
