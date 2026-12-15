import type { Metadata } from "next";
import { Suspense } from "react";

import { Chat } from "@/components/chat/chat";
import { requirePageContext } from "@/server/auth/context";

export const metadata: Metadata = { title: "Ask the analyst" };

async function AskContent() {
  await requirePageContext();
  return <Chat />;
}

export default function AskPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <AskContent />
    </Suspense>
  );
}
