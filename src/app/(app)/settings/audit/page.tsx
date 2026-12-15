import type { Metadata } from "next";
import { Suspense } from "react";

import { listAudit } from "@/server/audit";
import { requirePageContext } from "@/server/auth/context";
import { runWithWorkspace } from "@/server/db/client";

export const metadata: Metadata = { title: "Audit log" };

const formatTime = (date: Date) =>
  date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

function describe(metadata: Record<string, unknown>): string {
  const entries = Object.entries(metadata).filter(([, v]) => typeof v !== "object");
  return entries.map(([k, v]) => `${k}: ${String(v)}`).join(", ");
}

async function AuditContent() {
  const context = await requirePageContext("audit:read");
  const entries = await runWithWorkspace(context.workspaceId, () => listAudit());

  return (
    <section aria-labelledby="audit-heading">
      <h2 id="audit-heading" className="mb-1 text-xl font-semibold">Audit log</h2>
      <p className="mb-4 text-muted">The latest {entries.length} actions in this workspace.</p>
      {entries.length === 0 ? (
        <p className="text-muted">Nothing has happened yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-rule text-muted">
              <th scope="col" className="py-2 pr-4 font-normal">When</th>
              <th scope="col" className="py-2 pr-4 font-normal">Who</th>
              <th scope="col" className="py-2 pr-4 font-normal">Action</th>
              <th scope="col" className="py-2 font-normal">Details</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-b border-rule/60 align-top">
                <td className="py-2 pr-4 whitespace-nowrap">{formatTime(e.createdAt)}</td>
                <td className="py-2 pr-4">{e.actor}</td>
                <td className="py-2 pr-4 whitespace-nowrap">{e.action}</td>
                <td className="py-2 text-muted">{[e.target, describe(e.metadata)].filter(Boolean).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function AuditPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <AuditContent />
    </Suspense>
  );
}
