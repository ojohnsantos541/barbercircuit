-- Allow the existing billing records to move from the test provider environment
-- to the live Asaas account. This migration changes metadata only; it creates no
-- customers, subscriptions, payments, or provider requests.
ALTER TABLE public.billing_subscriptions
  DROP CONSTRAINT IF EXISTS billing_subscriptions_environment_check;

ALTER TABLE public.billing_subscriptions
  ALTER COLUMN environment SET DEFAULT 'production';

ALTER TABLE public.billing_subscriptions
  ADD CONSTRAINT billing_subscriptions_environment_check
  CHECK (environment IN ('sandbox', 'production'));

-- The existing BarberCircuit billing rows are trial-only at cutover. Preserve
-- their IDs and trial dates while marking the account environment as production.
UPDATE public.billing_subscriptions
SET environment = 'production'
WHERE environment = 'sandbox';
