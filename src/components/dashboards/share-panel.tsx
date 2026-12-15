"use client";

import { useActionState } from "react";

import { createShareLinkAction, type ShareState } from "@/app/(app)/dashboards/actions";

export function CreateShareLink({ dashboardId }: { dashboardId: string }) {
  const [state, action, pending] = useActionState<ShareState, FormData>(createShareLinkAction, {});
  return (
    <div className="flex flex-col gap-3">
      <form action={action}>
        <input type="hidden" name="dashboardId" value={dashboardId} />
        <button type="submit" disabled={pending} className="rounded border border-rule px-3.5 py-1.5 text-sm font-semibold hover:bg-accent-soft disabled:opacity-60">
          Create share link
        </button>
      </form>
      {state.error && <p role="alert" className="text-loss">{state.error}</p>}
      {state.path && (
        <div role="status" className="max-w-2xl border-l-2 border-verified pl-4">
          <p className="font-semibold">Copy this link now. You won&apos;t be able to see it again.</p>
          <code className="mt-2 block rounded bg-accent-soft px-3 py-2 text-sm break-all select-all">
            {typeof window === "undefined" ? state.path : `${window.location.origin}${state.path}`}
          </code>
        </div>
      )}
    </div>
  );
}
