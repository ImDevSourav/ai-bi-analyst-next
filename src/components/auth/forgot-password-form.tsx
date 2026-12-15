"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { authClient } from "@/server/auth/auth-client";

const field = "w-full rounded border border-rule bg-surface px-3 py-2 outline-none focus:border-accent";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    const result = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setPending(false);
    if (result.error) return setError("Something went wrong. Try again in a moment.");
    setSent(true); // the same answer whether or not the address has an account
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Check your email</h1>
        <p role="status">If that address has an account, we sent a link to choose a new password. It works for 1 hour.</p>
        <Link href="/sign-in" className="text-accent underline underline-offset-4">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">Forgot your password?</h1>
      <p className="text-muted">Enter your email and we will send you a link to choose a new one.</p>
      <label className="flex flex-col gap-1.5 text-sm">
        Email
        <input name="email" type="email" required autoComplete="email" className={field} />
      </label>
      {error && <p role="alert" className="text-loss">{error}</p>}
      <button type="submit" disabled={pending} className="rounded bg-accent px-4 py-2.5 font-semibold text-paper disabled:opacity-60">
        {pending ? "One moment" : "Send reset link"}
      </button>
      <Link href="/sign-in" className="text-sm text-accent underline underline-offset-4">Back to sign in</Link>
    </form>
  );
}
