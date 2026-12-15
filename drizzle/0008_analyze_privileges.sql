-- After a bulk load the planner has no statistics for the new rows, and joins over them can take
-- seconds until autovacuum catches up. The app runs ANALYZE itself after each load, which needs the
-- MAINTAIN privilege on PostgreSQL 17+ (earlier versions require ownership and skip it with a warning).
DO $$
BEGIN
  IF current_setting('server_version_num')::int >= 170000
     AND EXISTS (SELECT FROM pg_roles WHERE rolname = 'bi_app') THEN
    GRANT MAINTAIN ON customers, products, orders, order_items TO bi_app;
  END IF;
END
$$;

-- Re-analyse sooner than the default 10% of rows changing.
ALTER TABLE customers SET (autovacuum_analyze_scale_factor = 0.02);
ALTER TABLE products SET (autovacuum_analyze_scale_factor = 0.02);
ALTER TABLE orders SET (autovacuum_analyze_scale_factor = 0.02);
ALTER TABLE order_items SET (autovacuum_analyze_scale_factor = 0.02);
