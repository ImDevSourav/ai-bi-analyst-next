import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const { next, reset } = await searchParams;
  return (
    <>
      {reset && <p role="status" className="mb-4 text-verified">Password changed. Sign in with the new one.</p>}
      <AuthForm mode="sign-in" next={next} />
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}
