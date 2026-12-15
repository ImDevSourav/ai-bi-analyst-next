# Deploy to Vercel + Neon

About 20 minutes. You need a GitHub account (the repo is already there), and free Neon and Vercel accounts.

## 1. Create the database (Neon)

1. Go to https://neon.tech, sign in, **Create project** (any name, Postgres 17, nearest region).
2. On the project dashboard open **Connect**. Turn **Connection pooling OFF** and copy the connection string. It looks like
   `postgresql://neondb_owner:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`
   This is your **admin URL**. (Use the direct host, without `-pooler`.)
3. Open the **SQL Editor** and run this once (pick your own password, 20+ characters):

```sql
CREATE ROLE bi_app LOGIN PASSWORD 'CHOOSE-A-LONG-PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT CONNECT ON DATABASE neondb TO bi_app;
GRANT USAGE ON SCHEMA public TO bi_app;
```

4. Your **app URL** is the admin URL with the user and password swapped:
   `postgresql://bi_app:CHOOSE-A-LONG-PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`

Why two users: the app connects as `bi_app`, which cannot bypass row-level security, so one workspace can never read another's data. Migrations run as the owner.

## 2. Create the tables (from your laptop, once)

```bash
cd "/Users/souravnag/Documents/My Target/ai-bi-analyst-next"
DATABASE_ADMIN_URL='<admin URL from step 1.2>' pnpm db:migrate
```

You should see "migrations applied successfully". Run this again after any future update that adds a migration.

## 3. Deploy the app (Vercel)

1. Go to https://vercel.com, sign in with GitHub, **Add New → Project**, and import `ai-bi-analyst-next`. (If it is not listed, click **Adjust GitHub App permissions** and allow the repo.)
2. Framework is detected as Next.js. Leave build settings as they are.
3. Open **Environment Variables** and add:

| Name | Value |
|---|---|
| `DATABASE_URL` | the **app URL** (bi_app) |
| `BETTER_AUTH_SECRET` | a random string of 32+ characters (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | `https://YOUR-PROJECT.vercel.app` (your production URL; see step 4) |

Optional:

| Name | Purpose |
|---|---|
| `LLM_PROVIDER` (`gemini`, `groq` or `anthropic`) and `LLM_API_KEY` | real model answers; without them the app answers with built-in rules |
| `CRON_SECRET` (16+ characters) | turns on the Monday digest job |
| `RESEND_API_KEY`, `EMAIL_FROM` | email digests (Slack needs neither) |
| `LANGFUSE_SECRET_KEY`, `LANGFUSE_PROJECT_ID` | tracing |

4. Click **Deploy**. When it finishes, copy the production URL. If it differs from what you put in `BETTER_AUTH_URL`, fix that variable and **Redeploy** (Deployments → ⋯ → Redeploy). Sign-up fails with an origin error if the two do not match exactly.

## 4. Check it works

1. Open `https://YOUR-PROJECT.vercel.app/api/health`. Expect `"status":"ok"`, `"database":true` and `"rowLevelSecurity":true`. If `rowLevelSecurity` is false, `DATABASE_URL` is using the owner and not `bi_app`.
2. Sign up, click **Load sample data**, then try Ask, pin a chart, and create a share link.
3. `/docs` shows the API reference.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Sign-up or sign-in says invalid origin | `BETTER_AUTH_URL` must equal the site URL exactly (https, no trailing slash). Redeploy after changing it. |
| `/api/health` says `database:false` | Wrong `DATABASE_URL`, or the `bi_app` role was not created (step 1.3). |
| Migration fails on `bi_query` or `GRANT` | Run it with the owner URL as `DATABASE_ADMIN_URL`, and create `bi_app` first. |
| "prepared statement does not exist" | You used the pooled Neon URL. Use the direct one (no `-pooler`). |
| Digest never arrives | Set `CRON_SECRET`; email also needs `RESEND_API_KEY` and `EMAIL_FROM`. The schedule is in `vercel.json` (Mondays 08:00 UTC). |

## Updating later

Push to `main`; Vercel redeploys automatically. If the update includes a new file in `drizzle/`, run step 2 first.
