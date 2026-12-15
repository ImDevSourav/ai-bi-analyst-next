"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { authClient } from "@/server/auth/auth-client";

const MIN_PASSWORD_LENGTH = 8;
const field = "w-full rounded border border-rule bg-surface px-3 py-2 outline-none focus:border-accent";

export function ResetPasswordForm({ token }: { token: string | undefined }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">This link does not work</h1>
        <p className="text-muted">It may have expired or already been used.</p>
        <Link href="/forgot-password" className="text-accent underline underline-offset-4">Request a new link</Link>
      </div>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) return setError("The two passwords do not match.");
    setPending(true);
    const result = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (result.error) return setError("This link has expired or was already used. Request a new one.");
    router.push("/sign-in?reset=1");
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">Choose a new password</h1>
      <label className="flex flex-col gap-1.5 text-sm">
        New password
        <input name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={field} />
        <span className="text-muted">At least {MIN_PASSWORD_LENGTH} characters.</span>
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        Confirm new password
        <input name="confirm" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={field} />
      </label>
      {error && <p role="alert" className="text-loss">{error}</p>}
      <button type="submit" disabled={pending} className="rounded bg-accent px-4 py-2.5 font-semibold text-paper disabled:opacity-60">
        {pending ? "One moment" : "Save new password"}
      </button>
    </form>
  );
}
