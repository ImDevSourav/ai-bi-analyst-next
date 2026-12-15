"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/server/auth/auth-client";

export function AcceptInvitation({ invitationId }: { invitationId: string }) {
  const router = useRouter();
  const { data: session, isPending: loading } = authClient.useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/accept-invitation/${invitationId}`);

  async function accept() {
    setBusy(true);
    setError(null);
    const result = await authClient.organization.acceptInvitation({ invitationId });
    setBusy(false);
    if (result.error) {
      setError(result.error.message ?? "This invitation can't be accepted.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  if (loading) return <p className="text-muted">Checking your session…</p>;
  if (!session) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted">Sign in with the email address that was invited to accept.</p>
        <div className="flex gap-4">
          <Link href={`/sign-in?next=${next}`} className="rounded bg-accent px-4 py-2 font-semibold text-paper">Sign in</Link>
          <Link href={`/sign-up?next=${next}`} className="px-2 py-2 text-accent underline underline-offset-4">Create an account</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">You are signed in as {session.user.email}.</p>
      {error && <p role="alert" className="text-loss">{error}</p>}
      <button type="button" onClick={() => void accept()} disabled={busy} className="w-fit rounded bg-accent px-4 py-2 font-semibold text-paper disabled:opacity-60">
        Join workspace
      </button>
    </div>
  );
}
