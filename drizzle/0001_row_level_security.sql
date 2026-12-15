-- Tenant isolation: a row is visible only when its workspace_id matches the
-- `app.workspace_id` setting that the app sets for each request (see src/server/db/client.ts).
-- An unset setting matches nothing, so forgetting to scope a query returns no rows
-- instead of someone else's data. FORCE applies the policy to the table owner as well.

DO $$
DECLARE
  tenant_table text;
BEGIN
  FOREACH tenant_table IN ARRAY ARRAY['customers', 'products', 'orders', 'order_items', 'audit_log']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)
         WITH CHECK (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)',
      tenant_table
    );
  END LOOP;
END
$$;

-- Let the restricted app role use everything this migration set owns, now and for future tables.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'bi_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO bi_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO bi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO bi_app;
  END IF;
END
$$;
