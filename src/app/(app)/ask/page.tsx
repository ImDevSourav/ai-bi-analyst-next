import type { Metadata } from "next";
import { Suspense } from "react";

import { Chat } from "@/components/chat/chat";
import { listDashboards } from "@/modules/dashboards/store";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

export const metadata: Metadata = { title: "Ask the analyst" };

async function AskContent() {
  const context = await requirePageContext();
  const pinTargets = can(context.role, "dashboards:manage")
    ? (await listDashboards(context.workspaceId)).map(({ id, name }) => ({ id, name }))
    : null;
  return <Chat pinTargets={pinTargets} />;
}

export default function AskPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <AskContent />
    </Suspense>
  );
}
