"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { authClient } from "@/server/auth/auth-client";

type Mode = "sign-in" | "sign-up";

const COPY = {
  "sign-in": {
    title: "Sign in",
    submit: "Sign in",
    switchText: "New here?",
    switchLink: "Create an account",
    switchHref: "/sign-up",
  },
  "sign-up": {
    title: "Create your account",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchHref: "/sign-in",
  },
} as const;

const MIN_PASSWORD_LENGTH = 8;

/** Only follow same-site paths after sign-in, never an address a link supplied. */
const safeNext = (next: string | undefined): string => (next?.startsWith("/") && !next.startsWith("//") ? next : "/");

export function AuthForm({ mode, next }: { mode: Mode; next?: string }) {
  const router = useRouter();
  const copy = COPY[mode];
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const destination = safeNext(next);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");

    const result =
      mode === "sign-up"
        ? await authClient.signUp.email({ name: String(form.get("name") ?? ""), email, password })
        : await authClient.signIn.email({ email, password });

    setPending(false);
    if (result.error) {
      setError(result.error.message ?? "Something went wrong. Try again.");
      return;
    }
    router.push(destination);
    router.refresh();
  }

  const field = "w-full rounded border border-rule bg-surface px-3 py-2 outline-none focus:border-accent";
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight">{copy.title}</h1>
      {mode === "sign-up" && (
        <label className="flex flex-col gap-1.5 text-sm">
          Name
          <input name="name" required autoComplete="name" className={field} />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm">
        Email
        <input name="email" type="email" required autoComplete="email" className={field} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        Password
        <input
          name="password"
          type="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
          className={field}
        />
        {mode === "sign-up" && <span className="text-muted">At least {MIN_PASSWORD_LENGTH} characters.</span>}
        {mode === "sign-in" && (
          <Link href="/forgot-password" className="self-start text-accent underline underline-offset-4">
            Forgot password?
          </Link>
        )}
      </label>
      {error && (
        <p role="alert" className="text-loss">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-accent px-4 py-2.5 font-semibold text-paper disabled:opacity-60"
      >
        {pending ? "One moment" : copy.submit}
      </button>
      <p className="text-sm text-muted">
        {copy.switchText}{" "}
        <Link
          href={next ? `${copy.switchHref}?next=${encodeURIComponent(destination)}` : copy.switchHref}
          className="text-accent underline underline-offset-4"
        >
          {copy.switchLink}
        </Link>
      </p>
    </form>
  );
}
