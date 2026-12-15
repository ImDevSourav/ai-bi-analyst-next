import type { Metadata } from "next";
import { Suspense } from "react";

import { loadSampleDataAction } from "@/app/(app)/actions";
import { ImportWizard } from "@/components/import/import-wizard";
import { listJobs } from "@/modules/ingestion/import-store";
import { requirePageContext } from "@/server/auth/context";

export const metadata: Metadata = { title: "Data" };

const formatTime = (date: Date) =>
  date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

async function RecentImports({ workspaceId }: { workspaceId: string }) {
  const jobs = (await listJobs(workspaceId)).filter((j) => j.status === "completed" || j.status === "failed");
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="recent-heading">
      <h3 id="recent-heading" className="mb-2 text-sm font-semibold">Recent imports</h3>
      <ul className="max-w-2xl divide-y divide-rule border-y border-rule text-sm">
        {jobs.map((job) => (
          <li key={job.id} className="flex flex-wrap justify-between gap-2 py-2">
            <span>{formatTime(job.createdAt)}</span>
            <span className={job.status === "failed" ? "text-loss" : "text-muted"}>
              {job.status === "failed"
                ? `Failed: ${job.error}`
                : `${(job.report?.rowsOut.orders ?? 0).toLocaleString("en-US")} orders loaded`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function DataContent() {
  const context = await requirePageContext("data:import");
  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="import-heading" className="flex flex-col gap-4">
        <h2 id="import-heading" className="text-xl font-semibold">Import your data</h2>
        <ImportWizard />
      </section>
      <RecentImports workspaceId={context.workspaceId} />
      <section aria-labelledby="sample-heading" className="flex flex-col items-start gap-2">
        <h2 id="sample-heading" className="text-xl font-semibold">Sample data</h2>
        <p className="max-w-xl text-muted">Replace this workspace&apos;s data with the bundled sample store.</p>
        <form action={loadSampleDataAction}>
          <button type="submit" className="rounded border border-rule px-3.5 py-1.5 text-sm font-semibold">Load sample data</button>
        </form>
      </section>
    </div>
  );
}

export default function DataPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <DataContent />
    </Suspense>
  );
}
