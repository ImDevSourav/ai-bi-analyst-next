import { getDb, withWorkspaceTx } from "@/server/db/client";
import { auditLog } from "@/server/db/schema";
import { sql } from "drizzle-orm";


import type { Actor } from "./auth/context";

/** Scheduled jobs act as the system, not as a person. */
export type AuditActor = Actor | { readonly type: "system" };

export type AuditAction =
  | "workspace.sample_data_loaded"
  | "question.asked"
  | "api_key.created"
  | "api_key.revoked"
  | "member.invited"
  | "member.role_changed"
  | "member.removed"
  | "import.started"
  | "import.completed"
  | "import.failed"
  | "dashboard.created"
  | "dashboard.deleted"
  | "dashboard.chart_pinned"
  | "share_link.created"
  | "share_link.revoked"
  | "alerts.settings_changed"
  | "alerts.digest_sent"
  | "mcp.tool_called";

export interface AuditEvent {
  readonly workspaceId: string;
  readonly actor: AuditActor;
  readonly action: AuditAction;
  readonly target?: string;
  readonly metadata?: Record<string, unknown>;
}

/** Never throws: a failing log write must not break the action it describes, but it is reported. */
export async function recordAudit(event: AuditEvent): Promise<void> {
  try {
    await withWorkspaceTx(event.workspaceId, (tx) =>
      tx.insert(auditLog).values({
        workspaceId: event.workspaceId,
        actorId: event.actor.type === "user" ? event.actor.userId : null,
        actorType: event.actor.type,
        action: event.action,
        target: event.target ?? null,
        metadata: event.metadata ?? {},
      }),
    );
  } catch (error) {
    console.error("audit log write failed", event.action, error);
  }
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  target: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const DEFAULT_AUDIT_LIMIT = 100;

/** The current workspace's most recent entries (call inside runWithWorkspace). */
export async function listAudit(limit = DEFAULT_AUDIT_LIMIT): Promise<AuditEntry[]> {
  const rows = await getDb().execute<{
    id: string;
    actor_name: string | null;
    actor_type: string;
    action: string;
    target: string | null;
    metadata: Record<string, unknown>;
    created_at: Date;
  }>(sql`
    select a.id, u.name as actor_name, a.actor_type, a.action, a.target, a.metadata, a.created_at
    from audit_log a left join "user" u on u.id = a.actor_id
    order by a.created_at desc
    limit ${limit}`);
  return rows.map((r) => ({
    id: r.id,
    actor: r.actor_type === "api-key" ? "API key" : r.actor_type === "system" ? "Scheduled job" : (r.actor_name ?? "Deleted user"),
    action: r.action,
    target: r.target,
    metadata: r.metadata,
    createdAt: r.created_at,
  }));
}
