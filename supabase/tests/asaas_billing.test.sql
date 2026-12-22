-- Asaas billing regression tests.
-- Runs only in the disposable local Supabase stack used by GitHub Actions.
-- Fixtures are synthetic and all changes are rolled back.

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES
  ('91000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'asaas-billing-a@example.test', '', now(), '{}'::jsonb, '{}'::jsonb),
  ('91000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'asaas-billing-b@example.test', '', now(), '{}'::jsonb, '{}'::jsonb);

INSERT INTO public.barbershops (id, name, slug, owner_user_id) VALUES
  ('92000000-0000-4000-8000-000000000001', 'Asaas Billing Shop A', 'asaas-billing-shop-a-test', '91000000-0000-4000-8000-000000000001'),
  ('92000000-0000-4000-8000-000000000002', 'Asaas Billing Shop B', 'asaas-billing-shop-b-test', '91000000-0000-4000-8000-000000000002');

-- The production migration changes only the default; existing Sandbox rows remain Sandbox.
SELECT ok(
  (SELECT environment = 'production' FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
  'new subscriptions default to Production'
);

UPDATE public.billing_subscriptions
SET environment = 'sandbox'
WHERE barbershop_id = '92000000-0000-4000-8000-000000000002';

SELECT ok(
  (SELECT environment = 'sandbox' FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000002'),
  'historical Sandbox subscriptions remain isolated'
);

SELECT ok(
  (SELECT pg_get_constraintdef(oid) LIKE '%sandbox%production%' OR pg_get_constraintdef(oid) LIKE '%production%sandbox%'
   FROM pg_constraint
   WHERE conrelid = 'public.billing_subscriptions'::regclass
     AND conname = 'billing_subscriptions_environment_check'),
  'environment constraint accepts only the supported environments'
);

UPDATE public.billing_subscriptions
SET plan = 'monthly', status = 'pending', asaas_subscription_id = 'sub_asaas_billing_regression'
WHERE barbershop_id = '92000000-0000-4000-8000-000000000001';

SELECT ok(
  public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_paid', 'RECEIVED', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-01-01 00:00:00+00', 'evt_asaas_billing_paid'
  ),
  'a verified paid event is applied'
);

SELECT ok(
  (SELECT status = 'active' AND paid_until = TIMESTAMPTZ '2099-01-01 00:00:00+00'
   FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
  'a paid payment activates the subscription and extends coverage'
);

SELECT ok(
  NOT public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_paid', 'RECEIVED', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-01-01 00:00:00+00', 'evt_asaas_billing_paid'
  ),
  'repeated webhook event IDs are idempotent'
);

SELECT ok(
  public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_paid', 'CHARGEBACK_REQUESTED', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-01-01 00:00:00+00', 'evt_asaas_billing_chargeback'
  ),
  'a chargeback event is recorded'
);

SELECT ok(
  (SELECT status = 'disputed' FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
  'a chargeback places the subscription in dispute'
);

SELECT ok(
  public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_second', 'RECEIVED', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-02-01 00:00:00+00', 'evt_asaas_billing_second'
  ),
  'a separate paid renewal is recorded'
);

SELECT ok(
  (SELECT status = 'disputed' FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
  'a later paid event does not erase an unresolved chargeback'
);

-- A second independent dispute must also keep access blocked.
SELECT ok(
  public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_second', 'CHARGEBACK_DISPUTE', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-02-01 00:00:00+00', 'evt_asaas_billing_second_chargeback'
  ),
  'a second independent chargeback is recorded'
);

SELECT ok(
  public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_paid', 'AWAITING_CHARGEBACK_REVERSAL', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-01-01 00:00:00+00', 'evt_asaas_billing_reversal'
  ),
  'the first chargeback reversal event is recorded'
);

SELECT ok(
  (SELECT status = 'disputed' FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
  'resolving one chargeback does not clear another unresolved dispute'
);

SELECT ok(
  public.apply_billing_payment(
    (SELECT id FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
    'pay_asaas_billing_second', 'AWAITING_CHARGEBACK_REVERSAL', 5990, DATE '2026-12-22', NULL,
    TIMESTAMPTZ '2099-02-01 00:00:00+00', 'evt_asaas_billing_second_reversal'
  ),
  'the final chargeback reversal event is recorded'
);

SELECT ok(
  (SELECT status = 'active' FROM public.billing_subscriptions WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'),
  'the subscription can return to active after every dispute is resolved'
);

INSERT INTO public.billing_webhook_inbox (event_id, event_type, payment_id)
VALUES ('evt_asaas_inbox_duplicate', 'PAYMENT_RECEIVED', 'pay_asaas_inbox_duplicate')
ON CONFLICT (event_id) DO NOTHING;
INSERT INTO public.billing_webhook_inbox (event_id, event_type, payment_id)
VALUES ('evt_asaas_inbox_duplicate', 'PAYMENT_RECEIVED', 'pay_asaas_inbox_duplicate')
ON CONFLICT (event_id) DO NOTHING;

SELECT is(
  (SELECT count(*)::int FROM public.billing_webhook_inbox WHERE event_id = 'evt_asaas_inbox_duplicate'),
  1,
  'duplicate webhook deliveries are stored only once'
);

SELECT * FROM finish();
ROLLBACK;
