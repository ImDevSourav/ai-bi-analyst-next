"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { seedFromDirectory } from "@/modules/ingestion/seed";
import { recordAudit } from "@/server/audit";
import { requirePageContext } from "@/server/auth/context";

/** Fills an empty workspace with the bundled sample dataset (replaces any data already there). */
export async function loadSampleDataAction(): Promise<void> {
  const context = await requirePageContext("data:import");
  const report = await seedFromDirectory(context.workspaceId);
  await recordAudit({
    workspaceId: context.workspaceId,
    actor: context.actor,
    action: "workspace.sample_data_loaded",
    metadata: { rows: report.rowsOut },
  });
  revalidatePath("/", "layout");
  redirect("/?loaded=sample"); // a new URL, so the browser never shows the cached empty page
}
