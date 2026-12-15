import Link from "next/link";

import { loadSampleDataAction } from "@/app/(app)/actions";

export function EmptyWorkspace({ canImport }: { canImport: boolean }) {
  return (
    <section className="max-w-2xl">
      <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight md:text-5xl">This workspace has no data yet</h1>
      {canImport ? (
        <>
          <p className="mt-3 text-lg text-muted">
            Try it with a sample store (about 5,500 orders), or upload your own customers, products and orders.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <form action={loadSampleDataAction}>
              <button type="submit" className="rounded bg-accent px-4 py-2.5 font-semibold text-paper">
                Load sample data
              </button>
            </form>
            <Link href="/settings/data" className="text-accent underline underline-offset-4">
              Upload your own data
            </Link>
          </div>
        </>
      ) : (
        <p className="mt-3 text-lg text-muted">Ask a workspace admin to load or upload data.</p>
      )}
    </section>
  );
}
