import type { Metadata } from "next";
import { Suspense } from "react";

import { CreateKeyForm } from "@/components/settings/create-key-form";
import { listApiKeys } from "@/server/auth/api-keys";
import { requirePageContext } from "@/server/auth/context";

import { revokeApiKeyAction } from "./actions";

export const metadata: Metadata = { title: "API keys" };

const formatDate = (date: Date | null) =>
  date ? date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }) : "never";

async function KeysContent() {
  const context = await requirePageContext("keys:manage");
  const keys = await listApiKeys(context.workspaceId);

  return (
    <section aria-labelledby="keys-heading" className="flex flex-col gap-6">
      <div>
        <h2 id="keys-heading" className="text-xl font-semibold">API keys</h2>
        <p className="mt-1 max-w-2xl text-muted">
          Keys give read-only access to this workspace&apos;s analysis through the API. Send one as{" "}
          <code className="rounded bg-accent-soft px-1.5 py-0.5 text-sm">Authorization: Bearer &lt;key&gt;</code> to{" "}
          <code className="rounded bg-accent-soft px-1.5 py-0.5 text-sm">POST /api/v1/ask</code> or{" "}
          <code className="rounded bg-accent-soft px-1.5 py-0.5 text-sm">GET /api/v1/kpis</code>.
        </p>
      </div>
      <CreateKeyForm />
      {keys.length === 0 ? (
        <p className="text-muted">No keys yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-rule text-muted">
              <th scope="col" className="py-2 pr-4 font-normal">Name</th>
              <th scope="col" className="py-2 pr-4 font-normal">Key</th>
              <th scope="col" className="py-2 pr-4 font-normal">Created</th>
              <th scope="col" className="py-2 pr-4 font-normal">Last used</th>
              <th scope="col" className="py-2 font-normal"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id} className="border-b border-rule/60">
                <td className="py-2 pr-4">{key.name}</td>
                <td className="py-2 pr-4"><code>{key.keyPrefix}…</code></td>
                <td className="py-2 pr-4">{formatDate(key.createdAt)}</td>
                <td className="py-2 pr-4">{formatDate(key.lastUsedAt)}</td>
                <td className="py-2 text-right">
                  {key.revokedAt ? (
                    <span className="text-muted">Revoked</span>
                  ) : (
                    <form action={revokeApiKeyAction}>
                      <input type="hidden" name="id" value={key.id} />
                      <button type="submit" className="text-loss underline underline-offset-4">Revoke</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function ApiKeysPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded bg-rule/40" aria-busy="true" />}>
      <KeysContent />
    </Suspense>
  );
}
