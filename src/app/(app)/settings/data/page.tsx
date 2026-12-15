import type { Metadata } from "next";
import { Suspense } from "react";

import { loadSampleDataAction } from "@/app/(app)/actions";
import { requirePageContext } from "@/server/auth/context";

export const metadata: Metadata = { title: "Data" };

async function DataContent() {
  await requirePageContext("data:import");
  return (
    <section aria-labelledby="data-heading" className="flex flex-col gap-6">
      <h2 id="data-heading" className="text-xl font-semibold">Data</h2>
      <form action={loadSampleDataAction} className="flex flex-col items-start gap-2">
        <p className="max-w-xl text-muted">Replace this workspace&apos;s data with the bundled sample store.</p>
        <button type="submit" className="rounded border border-rule px-3.5 py-1.5 text-sm font-semibold">Load sample data</button>
      </form>
    </section>
  );
}

export default function DataPage() {
  return (
    <Suspense fallback={<div className="h-32 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <DataContent />
    </Suspense>
  );
}
