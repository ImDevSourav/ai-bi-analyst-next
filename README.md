# AI BI Analyst (Next.js)

An AI business analyst for e-commerce data. Ask questions in plain English and get answers computed from real data: the LLM only chooses which analysis to run, the numbers come from SQL, and every figure in an answer is verified against the data.

> Status: Phases 0–4 done: analytics core, streaming agent, product UI, and the multi-tenant platform (accounts, workspaces, row-level security, uploads). See the roadmap below.

## Stack

Next.js 16 (App Router) · TypeScript (strict) · Postgres 17 · Drizzle ORM · Zod · Vitest · GitHub Actions

## Getting started

Requires Node 22+, pnpm and Docker.

```bash
nvm use                       # picks Node 22 from .nvmrc
pnpm install
cp .env.example .env.local    # then set the variables below
pnpm db:up                    # Postgres in Docker (host port 5434) plus the restricted app role
pnpm db:migrate               # runs as DATABASE_ADMIN_URL
pnpm dev                      # http://localhost:3000
```

Variables for `.env.local`:

| Variable | Value for local development |
|---|---|
| `DATABASE_URL` | `postgres://bi_app:bi_app@localhost:5434/bi_analyst` (the restricted app role) |
| `DATABASE_ADMIN_URL` | `postgres://postgres:postgres@localhost:5434/bi_analyst` (migrations only) |
| `BETTER_AUTH_SECRET` | any random string of 32+ characters (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | `http://localhost:3000` |

Create an account at `/sign-up`; you get a workspace of your own and can load the sample store from the empty dashboard. `pnpm db:seed` is a developer shortcut that creates a stand-alone "Sample data" workspace.

Checks that CI runs: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Integration tests need `DATABASE_URL` and seed the database themselves.

## Architecture notes

- `src/modules/ingestion` cleans raw CSVs with explicit, tested rules and reports every fix applied.
- `src/modules/analytics` holds the metric logic. `semantic.ts` defines each metric once; all queries compose from it.
- `src/modules/analytics/__fixtures__/golden.json` holds the numbers the original Python implementation produced. `parity.test.ts` proves this port reproduces them exactly.

## Accounts, workspaces and security

- **Workspaces.** Every user has at least one workspace (a Better Auth organization). Roles: *owner* and *admin* manage data, members, API keys and the audit log; *member* can read the dashboard and ask questions. Invitations are links an admin copies from Settings, Members.
- **Tenant isolation is enforced by Postgres.** Each business table has a `workspace_id` and a row-level security policy keyed on the `app.workspace_id` setting, which the app sets per query inside a short transaction. The app connects as `bi_app`, a role with no superuser or `BYPASSRLS` rights, so a missing `WHERE` clause returns nothing instead of leaking another workspace's rows. `GET /api/health` reports `rowLevelSecurity: true` when this is in effect, and `src/server/db/tenant-isolation.test.ts` proves it.
- **API keys.** Read-only keys (`Authorization: Bearer biak_...`) for `POST /api/v1/ask` and `GET /api/v1/kpis`. Only a SHA-256 hash is stored; the key is shown once.
- **Rate limits.** 20 questions and 60 KPI reads per minute per user or key, counted in Postgres so they hold across server instances. Exceeding them returns `429` with `Retry-After`.
- **Audit log.** Who asked what, who created or revoked a key, who changed membership or loaded data, per workspace.

In production create the restricted role yourself (see `docker/initdb/01-app-role.sql`), run migrations with the owner's connection string, and give the app the restricted role's.

## Bringing your own data

Settings, Data takes one CSV or Excel file for each of customers, products, orders and order items (10 MB each). The flow:

1. **Upload and preview.** Each file is parsed, and a column mapping is suggested from its headers (exact names, then common aliases such as `Cust No` or `Qty`).
2. **Confirm the mapping.** Required fields must point at a column; a column cannot feed two fields. Problems are reported before anything runs.
3. **Import in the background.** The request returns at once and the job runs after the response (reading, cleaning, loading), reporting its stage to the page. One import runs per workspace at a time; a crashed job times out after 15 minutes. The new data replaces the workspace's data in a single transaction, so a failed import changes nothing.
4. **Read the data-quality report.** Rows read and kept per file, and every fix applied: duplicates removed, bad dates and unknown IDs dropped, missing prices filled. The uploaded bytes are deleted when the job ends; only the report is kept.

`runImportJob` is the boundary for moving this onto a queue worker (for example Inngest or pg-boss) when imports outgrow a single request.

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

## Governed text-to-SQL

For questions no fixed tool covers, the model can call `run_sql_query`. Model-written SQL is untrusted, so it passes three gates (`src/modules/analytics/sql/`):

1. **Validator.** The text is parsed; only a single `SELECT` (CTEs and unions allowed) over `customers`, `products`, `orders` and `order_items` is accepted, using an allow-list of functions. Multiple statements, DDL/DML, locking clauses, other schemas and system catalogs, `pg_sleep`, `set_config`, file and large-object functions, and WITH names that shadow real tables are all refused with a reason the model can act on. The whole parsed tree is walked, so nothing is accepted just because it sits in an unusual clause.
2. **Read-only transaction as a narrow role.** The query runs in a `READ ONLY` transaction with a 5 second timeout, after `SET LOCAL ROLE bi_query`, a role created by migration `0004` that can read only the four business tables. Auth tables, API keys and the audit log are unreachable even if the validator had a bug. Row-level security still applies, so a hand-written `workspace_id` filter finds nothing in another workspace.
3. **Scope check.** After the query, the transaction verifies `app.workspace_id` is unchanged and rolls back otherwise. Results are capped at 100 rows and still go through the number guard.

`src/modules/analytics/sql/*.test.ts` is the red-team suite: 40+ hostile queries against the validator, and a second suite that skips the validator to prove the database layer holds by itself. One honest limit: `SET ROLE` can always return to the session role, so the role layer protects against a flawed allow-list, not against an attacker who can already run arbitrary statements. The single-statement rule in the validator is what prevents that.

## Saved dashboards, sharing and export

- Pin any chart from the analyst to a dashboard (admins and owners). A pinned widget stores a chart *definition* (metric, type, size), never data, so it shows current numbers each time it opens. Dashboards and widgets are behind row-level security.
- **Share links** give read-only access to one dashboard without signing in. The token is shown once and stored as a SHA-256 hash (same design as API keys), links expire after 30 days and can be revoked, pages are `noindex` with `no-referrer`, and public routes are rate limited per IP. Public views render only inside the link's own workspace.
- **CSV export** per chart (labels that look like spreadsheet formulas are neutralised). **PDF** is the browser's print dialog with a print stylesheet ("Print or save as PDF"), not a server-rendered file.

## Anomaly alerts and weekly digests

- **Detection** (`src/modules/analytics/anomalies.ts`): each day's revenue is compared with the same weekday over the previous 8 weeks, using the median and median absolute deviation so earlier outliers do not distort the baseline. A quiet Sunday is normal; a quiet Wednesday is flagged. Only past days are used, so results never change when newer data arrives. Also available to the analyst (`find_anomalies`: "any unusual days lately?").
- **Digest** (Settings → Alerts): last 7 days against the 7 before, top categories and unusual days, sent by email (Resend) and/or Slack. `GET /api/cron/digest` sends to every due workspace; `vercel.json` schedules it for Mondays 08:00 UTC and it needs `CRON_SECRET` (the scheduler sends it as a bearer token; without it the endpoint answers 503). Each workspace gets at most one a week, and one failing channel does not block the other.
- **Credentials**: the Slack webhook is accepted only for `https://hooks.slack.com/services/…`, redirects are refused, and it is stored encrypted (AES-256-GCM, key derived from `BETTER_AUTH_SECRET`) and never sent back to the browser. Email needs `RESEND_API_KEY` and `EMAIL_FROM`; without them Slack still works and the settings page says so. Test digests are limited to 5 an hour per workspace.

## Forecast and revenue bridge

- **Revenue bridge** (waterfall): last month to this month, with the five categories that moved it most and an "Other categories" remainder, so the steps add up exactly.
- **Forecast**: Holt linear trend on complete months, with a 95% range. Every forecast reports how far the same method missed when it predicted the last 3 known months blind, and says plainly that it knows nothing about promotions or seasons. Needs at least 6 months of history.
- Both are on the dashboard and available to the analyst (`forecast_revenue` tool; "forecast revenue for the next 3 months").

## Quick start

```bash
pnpm demo       # starts Postgres, migrates, runs the app at http://localhost:3100
pnpm test:all   # lint, types, tests and evals, build, browser tests
```

Then sign up and click **Load sample data**. Needs Docker and Node 22 (`.nvmrc`).

Deploying: see [DEPLOY.md](DEPLOY.md) (Vercel + Neon, about 20 minutes).

## Quality: evals, tests and benchmarks

- **Evals** (`pnpm eval`, run in CI): *grounding* (13 honest and 13 fabricated answers against known tool data: every invented figure must be caught and no honest one flagged), *routing* (29 questions to the right tool, 6 out-of-scope questions to none, write requests blocked) and *prompt injection* (a scripted model that obeys every hostile instruction, including ones hidden in product names, still cannot read credentials, change data, or state an unverified number). `pnpm eval:live` runs the golden questions against your real model when `LLM_API_KEY` is set.
  The grounding eval found two real gaps in the number guard, now fixed: near-miss figures within 5% were accepted, and invented small percentages were exempt as "small counts". Figures must now match to the precision they are written with.
- **End-to-end** (`pnpm e2e`, separate CI job): sign up, load data, ask, pin a chart, download CSV, share a link and revoke it, with a second workspace checked for isolation. Locally: `pnpm build`, then `E2E_BROWSER_CHANNEL=chrome pnpm e2e` (uses installed Chrome; CI installs Chromium).
- **Benchmark** (`pnpm bench -- --orders=100000`): loads synthetic data and times every analyst tool and the dashboard through the row-level-security path. It found two real operational issues, both fixed: fresh bulk loads need `ANALYZE` (the app now runs it, migration `0008` grants `MAINTAIN`), and Docker's default 64 MB shared memory breaks parallel queries (compose sets `shm_size`). On a laptop with the sample store (5,500 orders) every tool answers in 5–25 ms and the dashboard in about 50 ms; at 200,000 orders tools take roughly 150–650 ms and the full dashboard a few seconds, which is where composite indexes or pre-aggregation would come next.
- **Tracing**: set `LANGFUSE_SECRET_KEY` and `LANGFUSE_PROJECT_ID` (optionally `LANGFUSE_BASE_URL`, `LANGFUSE_CAPTURE_CONTENT=false`) to send each answer, tool call and model call to Langfuse over OpenTelemetry. The workspace is hashed and tool results are never sent.

## MCP server and API

- `POST /api/mcp` is a stateless MCP endpoint (streamable HTTP). Authenticate with a workspace API key; it exposes the same read-only tools, including governed SQL, and every call is audited and rate limited.
  ```json
  { "mcpServers": { "ai-bi-analyst": { "url": "https://YOUR-HOST/api/mcp", "headers": { "Authorization": "Bearer YOUR_API_KEY" } } } }
  ```
- `/docs` is the API reference and `/api/openapi.json` the OpenAPI 3.1 spec, generated from the same schemas that contract tests check real responses against.

## Roadmap

| Phase | Scope |
|---|---|
| 0 ✅ | Foundation: repo, CI, Docker, Drizzle, seed data |
| 1 ✅ | Analytics core and semantic layer (parity-tested against the original Python numbers) |
| 2 ✅ | Streaming agent: typed tools, number guard, fallback, memory |
| 3 ✅ | **Product v1**: dashboard, streaming chat, inline charts, provenance panel, insights, production Docker image and deploy notes |
| 4 ✅ | **SaaS platform** ✅ accounts, workspaces, roles, row-level security, audit log, API keys, rate limits, plus CSV/Excel upload with column mapping, background import and a data-quality report: auth, workspaces, roles, row-level security, audit log, API keys, rate limits; CSV/Excel upload with column mapping, background ingestion and a data-quality report |
| 5 | ✅ **Advanced analytics**: governed text-to-SQL with red-team tests, saved and shareable dashboards, PDF/CSV export, anomaly alerts with email and Slack digests, forecasting, revenue waterfall |
| 6 | ✅ **Production polish**: eval suite and Langfuse tracing, MCP server, public API docs, E2E tests, load-test benchmarks, README and demo video |

Seed data lives in `data/seed/` (copied from the original Python project).
