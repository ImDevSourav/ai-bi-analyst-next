# AI BI Analyst (Next.js)

An AI business analyst for e-commerce data. Ask questions in plain English and get answers computed from real data: the LLM only chooses which analysis to run, the numbers come from SQL, and every figure in an answer is verified against the data.

> Status: Phase 0 (foundation). See the roadmap below.

## Stack

Next.js 16 (App Router) · TypeScript (strict) · Postgres 17 · Drizzle ORM · Zod · Vitest · GitHub Actions

## Getting started

Requires Node 22+, pnpm and Docker.

```bash
nvm use                       # picks Node 22 from .nvmrc
pnpm install
cp .env.example .env.local
pnpm db:up                    # Postgres in Docker (host port 5433)
pnpm db:migrate
pnpm dev                      # http://localhost:3000, health at /api/health
```

Checks that CI runs: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Roadmap

| Phase | Scope |
|---|---|
| 0 | Foundation: repo, CI, Docker, Drizzle, seed data |
| 1 | Analytics core and semantic layer (parity-tested against the original Python numbers) |
| 2 | Streaming agent: typed tools, number guard, fallback, memory |
| 3 | Product UI: dashboard, chat, charts, provenance panel |
| 4 | Auth, workspaces, RBAC, row-level security, audit log, API keys |
| 5 | CSV/Excel upload, column mapping, background ingestion, data-quality report |
| 6 | Governed text-to-SQL with red-team tests |
| 7 | Saved dashboards, sharing, exports, anomaly alerts, email digest |
| 8 | Eval suite in CI, Langfuse tracing, MCP server, E2E tests |
| 9 | Forecasting, revenue waterfall, performance benchmarks, deploy |

Seed data lives in `data/seed/` (copied from the original Python project).
