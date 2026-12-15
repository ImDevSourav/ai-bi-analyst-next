import type { Metadata } from "next";
import Link from "next/link";

import { buildOpenApiDocument } from "@/modules/api-docs/openapi";

export const metadata: Metadata = {
  title: "API reference",
  description: "Read-only API for the AI Business Analyst: ask questions, fetch KPIs, or connect an MCP client.",
};

type Operation = {
  tags: string[];
  summary: string;
  description?: string;
  operationId: string;
  security?: unknown[];
  parameters?: { name: string; in: string; description?: string; required: boolean; schema: { type: string } }[];
  requestBody?: { content: { "application/json": { schema: unknown } } };
  responses: Record<string, { description: string; content?: { "application/json": { schema: unknown } } }>;
};

const EXAMPLES: Record<string, string> = {
  ask: `curl -X POST https://YOUR-HOST/api/v1/ask \\
  -H "Authorization: Bearer $API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"question": "What were the top 5 products by revenue?"}'`,
  kpis: `curl "https://YOUR-HOST/api/v1/kpis?start=2026-01-01&end=2026-03-31" \\
  -H "Authorization: Bearer $API_KEY"`,
  mcp: `{
  "mcpServers": {
    "ai-bi-analyst": {
      "url": "https://YOUR-HOST/api/mcp",
      "headers": { "Authorization": "Bearer YOUR_API_KEY" }
    }
  }
}`,
  health: `curl https://YOUR-HOST/api/health`,
};

const METHOD_STYLE: Record<string, string> = { get: "text-verified", post: "text-accent" };

export default function DocsPage() {
  const spec = buildOpenApiDocument();
  const operations = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({ path, method, operation: operation as unknown as Operation })),
  );

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-12 px-5 py-12 md:px-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold tracking-tight">API reference</h1>
        <p className="text-muted">{spec.info.description}</p>
        <p>
          Machine-readable: <a href="/api/openapi.json" className="underline underline-offset-4">openapi.json</a> (OpenAPI 3.1).{" "}
          <Link href="/sign-in" className="underline underline-offset-4">Sign in</Link> and open Settings → API keys to create a key.
        </p>
      </header>

      <section aria-labelledby="auth-heading" className="flex flex-col gap-2">
        <h2 id="auth-heading" className="text-xl font-semibold">Authentication</h2>
        <p>
          Send <code className="rounded bg-accent-soft px-1.5 py-0.5 text-sm">Authorization: Bearer &lt;key&gt;</code>. A key is read-only and
          limited to the workspace that issued it. Exceeding a rate limit returns <code>429</code> with a <code>Retry-After</code> header.
        </p>
      </section>

      {operations.map(({ path, method, operation }) => (
        <section key={operation.operationId} aria-labelledby={`op-${operation.operationId}`} className="flex flex-col gap-4 border-t border-rule pt-8">
          <h2 id={`op-${operation.operationId}`} className="flex flex-wrap items-baseline gap-3 text-xl font-semibold">
            <span className={`${METHOD_STYLE[method] ?? ""} font-mono text-base uppercase`}>{method}</span>
            <code>{path}</code>
          </h2>
          <p className="font-semibold">{operation.summary}</p>
          {operation.description && <p className="text-muted">{operation.description}</p>}

          {operation.parameters && (
            <ul className="flex flex-col gap-1 text-sm">
              {operation.parameters.map((p) => (
                <li key={p.name}>
                  <code>{p.name}</code> ({p.in}, {p.schema.type}{p.required ? ", required" : ""}): {p.description}
                </li>
              ))}
            </ul>
          )}

          <pre className="overflow-x-auto rounded bg-surface p-4 text-sm">{EXAMPLES[operation.operationId]}</pre>

          {operation.requestBody && (
            <details>
              <summary className="cursor-pointer underline underline-offset-4">Request body schema</summary>
              <pre className="mt-2 max-h-96 overflow-auto rounded bg-surface p-4 text-xs">{JSON.stringify(operation.requestBody.content["application/json"].schema, null, 2)}</pre>
            </details>
          )}

          <div className="flex flex-col gap-2">
            <h3 className="font-semibold">Responses</h3>
            {Object.entries(operation.responses).map(([status, response]) => (
              <details key={status}>
                <summary className="cursor-pointer">
                  <code>{status}</code> {response.description}
                </summary>
                {response.content && (
                  <pre className="mt-2 max-h-96 overflow-auto rounded bg-surface p-4 text-xs">{JSON.stringify(response.content["application/json"].schema, null, 2)}</pre>
                )}
              </details>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
