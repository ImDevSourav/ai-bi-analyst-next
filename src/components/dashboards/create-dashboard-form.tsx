"use client";

import { useActionState } from "react";

import { createDashboardAction, type FormState } from "@/app/(app)/dashboards/actions";

export function CreateDashboardForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createDashboardAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm text-muted">
        Dashboard name
        <input name="name" required maxLength={80} placeholder="e.g. Monday review" className="w-64 rounded border border-rule bg-surface px-2.5 py-1.5 text-ink" />
      </label>
      <button type="submit" disabled={pending} className="rounded bg-accent px-3.5 py-1.5 text-sm font-semibold text-paper disabled:opacity-60">
        Create dashboard
      </button>
      {state.error && <p role="alert" className="w-full text-loss">{state.error}</p>}
    </form>
  );
}
