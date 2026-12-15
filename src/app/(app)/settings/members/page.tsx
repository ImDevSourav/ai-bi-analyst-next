import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";

import { InviteForm } from "@/components/settings/invite-form";
import { getAuth } from "@/server/auth/auth";
import { requirePageContext } from "@/server/auth/context";
import { parseRole } from "@/server/auth/permissions";

import { changeRoleAction, removeMemberAction } from "./actions";

export const metadata: Metadata = { title: "Members" };

async function MembersContent() {
  const context = await requirePageContext("members:manage");
  const workspace = await getAuth().api.getFullOrganization({
    query: { organizationId: context.workspaceId },
    headers: await headers(),
  });
  const members = workspace?.members ?? [];
  const pending = (workspace?.invitations ?? []).filter((i) => i.status === "pending");
  const myId = context.actor.type === "user" ? context.actor.userId : null;

  return (
    <section aria-labelledby="members-heading" className="flex flex-col gap-6">
      <div>
        <h2 id="members-heading" className="text-xl font-semibold">Members</h2>
        <p className="mt-1 max-w-2xl text-muted">
          Members can read the dashboard and ask questions. Admins can also import data, manage keys and members, and read the audit log.
        </p>
      </div>
      <InviteForm />
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-rule text-muted">
            <th scope="col" className="py-2 pr-4 font-normal">Person</th>
            <th scope="col" className="py-2 pr-4 font-normal">Role</th>
            <th scope="col" className="py-2 font-normal"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {members.map((m) => {
            const role = parseRole(m.role);
            const isMe = m.userId === myId;
            return (
              <tr key={m.id} className="border-b border-rule/60">
                <td className="py-2 pr-4">
                  {m.user.name}
                  {isMe && <span className="text-muted"> (you)</span>}
                  <span className="block text-muted">{m.user.email}</span>
                </td>
                <td className="py-2 pr-4">
                  {role === "owner" || isMe ? (
                    <span className="capitalize">{role}</span>
                  ) : (
                    <form action={changeRoleAction} className="flex items-center gap-2">
                      <input type="hidden" name="memberId" value={m.id} />
                      <select name="role" defaultValue={role} aria-label={`Role for ${m.user.name}`} className="rounded border border-rule bg-surface px-2 py-1">
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button type="submit" className="text-accent underline underline-offset-4">Save</button>
                    </form>
                  )}
                </td>
                <td className="py-2 text-right">
                  {role !== "owner" && !isMe && (
                    <form action={removeMemberAction}>
                      <input type="hidden" name="memberId" value={m.id} />
                      <button type="submit" className="text-loss underline underline-offset-4">Remove</button>
                    </form>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pending.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Waiting to join</h3>
          <ul className="divide-y divide-rule border-y border-rule text-sm">
            {pending.map((i) => (
              <li key={i.id} className="flex justify-between py-2">
                <span>{i.email}</span>
                <span className="text-muted capitalize">{i.role}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function MembersPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <MembersContent />
    </Suspense>
  );
}
