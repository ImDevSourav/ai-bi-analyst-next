"use client";

import { useEffect, useState } from "react";

interface Health {
  llm: { enabled: boolean; provider: string | null; model: string | null };
}

export function ModeBadge() {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/health", { signal: controller.signal })
      .then((r) => r.json() as Promise<Health>)
      .then(setHealth)
      .catch(() => undefined); // the badge is informational; stay empty if the API is down
    return () => controller.abort();
  }, []);

  if (!health) return <p className="h-9 text-sm text-muted" aria-hidden />;
  return (
    <p className="text-sm text-muted">
      {health.llm.enabled ? (
        <>
          Answers by <span className="text-ink">{health.llm.model}</span>
        </>
      ) : (
        "No model key set. Answers use built-in rules."
      )}
    </p>
  );
}
