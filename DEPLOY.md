# Deploy to Vercel + Neon

About 20 minutes. You need a GitHub account (the repo is already there), and free Neon and Vercel accounts.

## 1. Create the database (Neon)

1. Go to https://neon.tech, sign in, click **Create project** (any name, Postgres 17, nearest region).
2. On the project page click **Connect**. Switch **Connection pooling** OFF, then copy the connection string. It looks like
   `postgresql://neondb_owner:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`
   Keep it: this is your **admin URL**.

## 2. Create the app login and the tables (one command, from your laptop)

```bash
cd "/Users/souravnag/Documents/My Target/ai-bi-analyst-next"
pnpm install
pnpm setup:db 'PASTE-THE-ADMIN-URL-HERE'
```

It creates the restricted `bi_app` login, applies every migration, and prints a line like
`postgresql://bi_app:LONG-PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.
**Copy that line: it is your `DATABASE_URL` for Vercel, and it is shown only once.** (Running the command again keeps the old password; add `--reset` for a new one.)

Why two logins: the app connects as `bi_app`, which cannot bypass row-level security, so one workspace can never read another's data. Migrations use the owner login.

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
| `RESEND_API_KEY`, `EMAIL_FROM` | emails: **password reset** and digests (Slack needs neither). Without them, "Forgot password?" sends nothing. Resend only delivers to other people once you verify a domain; before that it can only send to your own address. |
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
| `/api/health` says `database:false` | Wrong `DATABASE_URL`, or step 2 was not run. |
| `pnpm setup:db` fails | Use the admin (owner) URL with pooling off, and check it ends with `?sslmode=require`. |
| "prepared statement does not exist" | You used the pooled Neon URL. Use the direct one (no `-pooler`). |
| Digest never arrives | Set `CRON_SECRET`; email also needs `RESEND_API_KEY` and `EMAIL_FROM`. The schedule is in `vercel.json` (Mondays 08:00 UTC). |

## Updating later

Push to `main`; Vercel redeploys automatically. If the update includes a new file in `drizzle/`, run `pnpm setup:db '<admin URL>'` again first.
