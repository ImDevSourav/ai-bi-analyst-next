"use client";

import { useActionState } from "react";

import { createApiKeyAction, type CreateKeyState } from "@/app/(app)/settings/api-keys/actions";

export function CreateKeyForm() {
  const [state, action, pending] = useActionState<CreateKeyState, FormData>(createApiKeyAction, {});
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-muted">
          Key name
          <input name="name" required maxLength={60} placeholder="e.g. Reporting script" className="w-64 rounded border border-rule bg-surface px-2.5 py-1.5 text-ink" />
        </label>
        <button type="submit" disabled={pending} className="rounded bg-accent px-3.5 py-1.5 text-sm font-semibold text-paper disabled:opacity-60">
          Create key
        </button>
      </form>
      {state.error && <p role="alert" className="text-loss">{state.error}</p>}
      {state.token && (
        <div role="status" className="max-w-2xl border-l-2 border-verified pl-4">
          <p className="font-semibold">Copy this key now. You won&apos;t be able to see it again.</p>
          <code className="mt-2 block rounded bg-accent-soft px-3 py-2 text-sm break-all select-all">{state.token}</code>
        </div>
      )}
    </div>
  );
}
