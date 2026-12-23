ALTER TABLE profiles ADD COLUMN IF NOT EXISTS recovery_digest text;

-- Only the Node database owner needs access. Supabase's HTTP API roles
-- must not be able to read or write sessions, verifiers or the group ledger.
DO $$
DECLARE
  app_table text;
  api_role text;
BEGIN
  FOREACH app_table IN ARRAY ARRAY['profiles','sessions','passkeys','ceremonies','attempts','ledger','delhites_migrations']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', app_table);
    EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', app_table);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')
    LOOP
      EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', app_table, api_role);
    END LOOP;
  END LOOP;
END $$;
