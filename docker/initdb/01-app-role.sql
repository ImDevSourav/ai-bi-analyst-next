-- Local/CI only. Creates the restricted role the app connects as.
-- It is NOT a superuser and has no BYPASSRLS, so row-level security always applies to it.
-- In production create an equivalent role by hand and use its credentials as DATABASE_URL.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bi_app') THEN
    CREATE ROLE bi_app LOGIN PASSWORD 'bi_app' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE bi_analyst TO bi_app;
GRANT USAGE ON SCHEMA public TO bi_app;
