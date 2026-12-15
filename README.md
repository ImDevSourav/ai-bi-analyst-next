# AI BI Analyst (Next.js)

An AI business analyst for e-commerce data. Ask questions in plain English and get answers computed from real data: the LLM only chooses which analysis to run, the numbers come from SQL, and every figure in an answer is verified against the data.

> Status: Phases 0–3 done: analytics core, streaming agent and the product UI (dashboard, chat with inline charts and a provenance panel). See the roadmap below.

## Stack

Next.js 16 (App Router) · TypeScript (strict) · Postgres 17 · Drizzle ORM · Zod · Vitest · GitHub Actions

## Getting started

Requires Node 22+, pnpm and Docker.

```bash
nvm use                       # picks Node 22 from .nvmrc
pnpm install
cp .env.example .env.local    # then set the DATABASE_URL port to 5434
pnpm db:up                    # Postgres in Docker (host port 5434)
pnpm db:migrate
pnpm db:seed                  # clean data/seed/*.csv and load it into Postgres
pnpm dev                      # http://localhost:3000, health at /api/health
```

Checks that CI runs: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Integration tests need `DATABASE_URL` and seed the database themselves.

## Architecture notes

- `src/modules/ingestion` cleans raw CSVs with explicit, tested rules and reports every fix applied.
- `src/modules/analytics` holds the metric logic. `semantic.ts` defines each metric once; all queries compose from it.
- `src/modules/analytics/__fixtures__/golden.json` holds the numbers the original Python implementation produced. `parity.test.ts` proves this port reproduces them exactly.

## Using it

- **Dashboard** (`/`): the finding first (what moved revenue last month), then KPIs, charts, top products and computed insights. The date range lives in the URL, so a filtered view can be shared.
- **Ask the analyst** (`/ask`): streaming chat. Figures that match the data are underlined, charts render inline, and "How I got this" shows the tools, arguments and raw rows behind each answer.

## Deploy

The app is one Next.js server plus Postgres.

```bash
docker build -t ai-bi-analyst-next .
docker run -p 3000:3000 -e DATABASE_URL=postgres://... ai-bi-analyst-next
```

Run `pnpm db:migrate` and `pnpm db:seed` against the production database once (with `DATABASE_URL` set). On Vercel, set `DATABASE_URL` (for example a Neon connection string) and optionally `LLM_PROVIDER` / `LLM_API_KEY`; no other configuration is needed. `GET /api/health` reports database and model status.

## The agent

`POST /api/chat` streams an answer using the AI SDK UI message protocol; `POST /api/ask` returns the same answer as JSON (`{ "question": "...", "use_llm": false }` forces deterministic rule-based mode).

1. The LLM only chooses among 10 typed tools (`src/modules/agent/tools.ts`). Arguments are validated with Zod before any query runs, and validation errors go back to the model so it can correct itself.
2. Progress (which tool is running) streams live. The answer text is sent only after the **number guard** has checked every figure against the tool results, so an unverified number is never shown. A failing answer is replaced by a data-only one.
3. Models are tried in a fallback chain (overloaded, rate limited, timeout or retired models move on to the next; bad credentials stop). If every model fails, or no key is set, a keyword router and templated answers take over.
4. Earlier turns are sent as memory (last 8 messages), so follow-up questions work.

Configure with `LLM_PROVIDER` (`gemini` | `groq` | `anthropic`), `LLM_API_KEY`, and optionally `LLM_MODEL`, `LLM_FALLBACK_MODELS` (comma separated) and `LLM_TIMEOUT_MS`. Without a key the app runs fully in rule-based mode.

## Roadmap

| Phase | Scope |
|---|---|
| 0 ✅ | Foundation: repo, CI, Docker, Drizzle, seed data |
| 1 ✅ | Analytics core and semantic layer (parity-tested against the original Python numbers) |
| 2 ✅ | Streaming agent: typed tools, number guard, fallback, memory |
| 3 ✅ | **Product v1**: dashboard, streaming chat, inline charts, provenance panel, insights, production Docker image and deploy notes |
| 4 | **SaaS platform**: auth, workspaces, roles, row-level security, audit log, API keys, rate limits; CSV/Excel upload with column mapping, background ingestion and a data-quality report |
| 5 | **Advanced analytics**: governed text-to-SQL with red-team tests, saved and shareable dashboards, PDF/CSV export, anomaly alerts with email and Slack digests, forecasting, revenue waterfall |
| 6 | **Production polish**: eval suite and Langfuse tracing, MCP server, public API docs, E2E tests, load-test benchmarks, README and demo video |

Seed data lives in `data/seed/` (copied from the original Python project).
