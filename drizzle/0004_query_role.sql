-- Governed text-to-SQL runs as `bi_query`, a role that can read only the four business tables.
-- The app role switches to it (SET LOCAL ROLE) for one read-only transaction, so even a query that
-- slipped past the validator cannot reach auth tables, API keys or the audit log.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bi_query') THEN
    CREATE ROLE bi_query NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  GRANT USAGE ON SCHEMA public TO bi_query;
  GRANT SELECT ON customers, products, orders, order_items TO bi_query;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'bi_app') THEN
    GRANT bi_query TO bi_app;
  END IF;
END
$$;
