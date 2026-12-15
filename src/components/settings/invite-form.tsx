"use client";

import { useActionState } from "react";

import { inviteMemberAction, type InviteState } from "@/app/(app)/settings/members/actions";

export function InviteForm() {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMemberAction, {});
  const field = "rounded border border-rule bg-surface px-2.5 py-1.5 text-ink";
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-muted">
          Email
          <input name="email" type="email" required className={`${field} w-64`} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          Role
          <select name="role" defaultValue="member" className={field}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className="rounded bg-accent px-3.5 py-1.5 text-sm font-semibold text-paper disabled:opacity-60">
          Invite
        </button>
      </form>
      {state.error && <p role="alert" className="text-loss">{state.error}</p>}
      {state.link && (
        <div role="status" className="max-w-2xl border-l-2 border-verified pl-4">
          <p className="font-semibold">Send this link to the person you invited. It works for 7 days.</p>
          <code className="mt-2 block rounded bg-accent-soft px-3 py-2 text-sm break-all select-all">{state.link}</code>
        </div>
      )}
    </div>
  );
}
