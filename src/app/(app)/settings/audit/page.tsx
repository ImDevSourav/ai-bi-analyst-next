import type { Metadata } from "next";
import { Suspense } from "react";

import { listAudit } from "@/server/audit";
import { requirePageContext } from "@/server/auth/context";
import { runWithWorkspace } from "@/server/db/client";

export const metadata: Metadata = { title: "Audit log" };

const formatTime = (date: Date) =>
  date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

const LABELS: Record<string, string> = {
  "workspace.sample_data_loaded": "Loaded sample data",
  "question.asked": "Asked the analyst",
  "api_key.created": "Created an API key",
  "api_key.revoked": "Revoked an API key",
  "member.invited": "Invited a member",
  "member.role_changed": "Changed a member's role",
  "member.removed": "Removed a member",
  "import.started": "Started a data import",
  "import.completed": "Finished a data import",
  "import.failed": "A data import failed",
  "dashboard.created": "Created a dashboard",
  "dashboard.deleted": "Deleted a dashboard",
  "dashboard.chart_pinned": "Pinned a chart",
  "share_link.created": "Created a share link",
  "share_link.revoked": "Revoked a share link",
  "alerts.settings_changed": "Changed alert settings",
  "alerts.digest_sent": "Sent the weekly digest",
  "mcp.tool_called": "Used a tool through MCP",
};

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
      <p className="mb-4 text-muted">Who did what in this workspace, newest first (latest {entries.length}).</p>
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
                <td className="py-2 pr-4 whitespace-nowrap"><span className="rounded-full bg-accent-soft px-2.5 py-0.5">{LABELS[e.action] ?? e.action}</span></td>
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
