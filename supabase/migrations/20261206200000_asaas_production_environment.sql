-- Keep historical Sandbox subscriptions attached to Sandbox metadata.
-- New subscriptions created after this cutover default to Production.
-- The application refuses to process a row whose environment differs from
-- the configured ASAAS_ENVIRONMENT, preventing cross-account lookups.
ALTER TABLE public.billing_subscriptions
  DROP CONSTRAINT IF EXISTS billing_subscriptions_environment_check;

ALTER TABLE public.billing_subscriptions
  ALTER COLUMN environment SET DEFAULT 'production';

ALTER TABLE public.billing_subscriptions
  ADD CONSTRAINT billing_subscriptions_environment_check
  CHECK (environment IN ('sandbox', 'production'));

-- Intentionally do not UPDATE existing rows: Sandbox customer/subscription/payment
-- identifiers are not portable to the live Asaas account.
