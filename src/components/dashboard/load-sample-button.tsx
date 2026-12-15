"use client";

import { useState, useTransition } from "react";

import { loadSampleDataAction } from "@/app/(app)/actions";

const STYLES = {
  primary: "rounded bg-accent px-4 py-2.5 font-semibold text-paper disabled:opacity-60",
  secondary: "rounded border border-rule px-3.5 py-1.5 text-sm font-semibold disabled:opacity-60",
} as const;

/**
 * Loading takes several seconds, so this shows progress, and finishes with a full page load of the
 * dashboard. A soft navigation after a server action left the stale empty page on screen.
 */
export function LoadSampleButton({ variant = "primary" }: { variant?: keyof typeof STYLES }) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function load() {
    setFailed(false);
    startTransition(async () => {
      try {
        await loadSampleDataAction();
        // A full load is deliberate (see the note above), so the Next.js router is not used here.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/");
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={load} disabled={pending} className={STYLES[variant]}>
        {pending ? "Loading sample data…" : "Load sample data"}
      </button>
      {failed && <p role="alert" className="text-loss">The sample data could not be loaded. Try again.</p>}
    </div>
  );
}
