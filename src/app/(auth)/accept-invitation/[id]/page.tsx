import type { Metadata } from "next";
import { Suspense } from "react";

import { AcceptInvitation } from "@/components/auth/accept-invitation";

export const metadata: Metadata = { title: "Join a workspace" };

async function Invitation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AcceptInvitation invitationId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">You&apos;ve been invited to a workspace</h1>
      <Suspense fallback={<div className="h-20 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
        <Invitation params={params} />
      </Suspense>
    </div>
  );
}
