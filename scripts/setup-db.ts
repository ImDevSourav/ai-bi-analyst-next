/**
 * One-time database setup for a hosted Postgres (Neon, Supabase, ...).
 *
 *   pnpm setup:db 'postgresql://OWNER:PASSWORD@HOST/DB?sslmode=require'
 *
 * Creates the restricted `bi_app` login the app connects as, applies all migrations, and prints the
 * DATABASE_URL to put in Vercel. Safe to run again: it keeps the existing password unless you pass --reset.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

import postgres from "postgres";

const adminUrl = process.argv.find((a) => a.startsWith("postgres"));
const roleArg = process.argv.find((a) => a.startsWith("--role="));
const role = roleArg ? roleArg.slice("--role=".length) : "bi_app";
const reset = process.argv.includes("--reset");

if (!adminUrl) {
  process.stderr.write("Usage: pnpm setup:db '<admin connection string>' [--reset]\n");
  process.exit(1);
}
if (!/^[a-z_][a-z0-9_]*$/.test(role)) {
  process.stderr.write("Role names may only use lowercase letters, digits and underscores.\n");
  process.exit(1);
}

async function main(url: string) {
  const parsed = new URL(url);
  const database = parsed.pathname.slice(1);
  const sql = postgres(url, { max: 1 });
  let password: string | null = null;
  try {
    const [existing] = await sql`select 1 from pg_roles where rolname = ${role}`;
    if (!existing || reset) {
      password = randomBytes(24).toString("base64url");
      // Role names cannot be bound as parameters; the name was validated above.
      await sql.unsafe(
        existing
          ? `alter role ${role} login password '${password}' nosuperuser nocreatedb nocreaterole nobypassrls`
          : `create role ${role} login password '${password}' nosuperuser nocreatedb nocreaterole nobypassrls`,
      );
    }
    await sql.unsafe(`grant connect on database "${database.replaceAll('"', '""')}" to ${role}`);
    await sql.unsafe(`grant usage on schema public to ${role}`);
  } finally {
    await sql.end();
  }

  const migrate = spawnSync("pnpm", ["db:migrate"], { stdio: "inherit", env: { ...process.env, DATABASE_ADMIN_URL: url } });
  if (migrate.status !== 0) process.exit(migrate.status ?? 1);

  process.stdout.write("\nDone. Tables are created.\n");
  if (password) {
    const app = new URL(url);
    app.username = role;
    app.password = password;
    process.stdout.write(`\nPut this in Vercel as DATABASE_URL (shown once, keep it safe):\n\n${app.toString()}\n\n`);
  } else {
    process.stdout.write(`\nThe ${role} role already existed, so its password was left alone. Use the DATABASE_URL you saved earlier, or run again with --reset for a new one.\n`);
  }
}

void main(adminUrl).catch((error: unknown) => {
  process.stderr.write(`Setup failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
