import type { Metadata } from "next";
import { Suspense } from "react";

import { Chat } from "@/components/chat/chat";
import { listDashboards } from "@/modules/dashboards/store";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";

export const metadata: Metadata = { title: "Ask the analyst" };

async function AskContent({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const context = await requirePageContext();
  const pinTargets = can(context.role, "dashboards:manage")
    ? (await listDashboards(context.workspaceId)).map(({ id, name }) => ({ id, name }))
    : null;
  const { q } = await searchParams;
  const initialQuestion = (Array.isArray(q) ? q[0] : q)?.slice(0, 500) ?? "";
  return <Chat pinTargets={pinTargets} initialQuestion={initialQuestion} />;
}

export default function AskPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <AskContent searchParams={searchParams} />
    </Suspense>
  );
}
