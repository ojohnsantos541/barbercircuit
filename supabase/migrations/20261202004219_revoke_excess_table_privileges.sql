-- Remove table privileges that public API roles do not need.
-- Keep SELECT/INSERT/UPDATE/DELETE grants unchanged; row access remains governed by RLS.
REVOKE TRUNCATE, TRIGGER, REFERENCES
  ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated;
