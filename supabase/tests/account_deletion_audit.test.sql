-- Account deletion audit regression tests.
-- Runs only against the disposable local Supabase database in CI.
-- All identities and business records are synthetic; the transaction is rolled back.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES (
  '91000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'deletion-audit-owner@example.test',
  '',
  now(),
  '{}'::jsonb,
  '{"full_name":"Deletion Audit Owner"}'::jsonb
);

INSERT INTO public.barbershops (id, name, slug, owner_user_id, is_active)
VALUES (
  '92000000-0000-4000-8000-000000000001',
  'Deletion Audit Test Shop',
  'deletion-audit-test-shop',
  '91000000-0000-4000-8000-000000000001',
  true
);

-- The claim RPC must be a tightly scoped SECURITY DEFINER function.
SELECT ok(
  (SELECT p.prosecdef FROM pg_proc p
   WHERE p.oid = 'public.claim_account_deletion_execution(uuid, uuid, timestamptz)'::regprocedure),
  'claim function is SECURITY DEFINER'
);
SELECT ok(
  (SELECT p.proconfig @> ARRAY['search_path=""'] FROM pg_proc p
   WHERE p.oid = 'public.claim_account_deletion_execution(uuid, uuid, timestamptz)'::regprocedure),
  'claim function pins an empty search_path'
);
SELECT ok(
  has_function_privilege('service_role', 'public.claim_account_deletion_execution(uuid, uuid, timestamptz)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.claim_account_deletion_execution(uuid, uuid, timestamptz)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.claim_account_deletion_execution(uuid, uuid, timestamptz)', 'EXECUTE'),
  'only service_role can execute the claim function'
);

-- Exercise the real authenticated request function and verify its immutable
-- name/slug snapshot is captured at request time.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true);
SELECT lives_ok(
  $$ SELECT public.request_my_barbershop_deletion() $$,
  'authenticated shop owner can create a deletion request'
);
RESET ROLE;

SELECT is(
  (SELECT barbershop_name FROM public.account_deletion_requests
   WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
   ORDER BY requested_at DESC LIMIT 1),
  'Deletion Audit Test Shop',
  'request stores the barbershop name snapshot'
);
SELECT is(
  (SELECT barbershop_slug FROM public.account_deletion_requests
   WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
   ORDER BY requested_at DESC LIMIT 1),
  'deletion-audit-test-shop',
  'request stores the barbershop slug snapshot'
);
SELECT ok(
  (SELECT deletion_report->>'request_snapshot_captured' = 'true'
   FROM public.account_deletion_requests
   WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
   ORDER BY requested_at DESC LIMIT 1),
  'request records that its snapshot was captured'
);

-- Only the matching requester can claim the request. A successful claim
-- changes the state, and a second claim must be rejected.
SET LOCAL ROLE service_role;
SELECT ok(
  public.claim_account_deletion_execution(
    (SELECT id FROM public.account_deletion_requests
     WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
     ORDER BY requested_at DESC LIMIT 1),
    '91000000-0000-4000-8000-000000000099',
    now()
  ) = false,
  'claim rejects a mismatched requester'
);
SELECT ok(
  public.claim_account_deletion_execution(
    (SELECT id FROM public.account_deletion_requests
     WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
     ORDER BY requested_at DESC LIMIT 1),
    '91000000-0000-4000-8000-000000000001',
    now()
  ) = true,
  'matching requester can claim an eligible request'
);
SELECT ok(
  public.claim_account_deletion_execution(
    (SELECT id FROM public.account_deletion_requests
     WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
     ORDER BY requested_at DESC LIMIT 1),
    '91000000-0000-4000-8000-000000000001',
    now()
  ) = false,
  'duplicate claim is rejected after the request is running'
);
RESET ROLE;

SELECT is(
  (SELECT status FROM public.account_deletion_requests
   WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
   ORDER BY requested_at DESC LIMIT 1),
  'under_review',
  'claim moves the request into under_review'
);
SELECT is(
  (SELECT deletion_report->>'execution_status' FROM public.account_deletion_requests
   WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
   ORDER BY requested_at DESC LIMIT 1),
  'running',
  'claim records running execution state'
);

SELECT ok(
  (SELECT deletion_report ? 'completed_steps'
      AND NOT (deletion_report ? 'step_details')
      AND NOT (deletion_report ? 'heartbeat_at')
      AND NOT (deletion_report ? 'files')
      AND NOT (deletion_report ? 'records')
   FROM public.account_deletion_requests
   WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
   ORDER BY requested_at DESC LIMIT 1),
  'claim initializes the simplified report without batch checkpoints or detailed inventories'
);

-- Simulate a persisted partial failure. The claim RPC must not silently retry
-- a paused or completed execution.
UPDATE public.account_deletion_requests
SET deletion_report = deletion_report || '{"execution_status":"paused"}'::jsonb
WHERE requester_user_id = '91000000-0000-4000-8000-000000000001';

SET LOCAL ROLE service_role;
SELECT ok(
  public.claim_account_deletion_execution(
    (SELECT id FROM public.account_deletion_requests
     WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
     ORDER BY requested_at DESC LIMIT 1),
    '91000000-0000-4000-8000-000000000001',
    now()
  ) = false,
  'paused execution requires review and cannot be reclaimed'
);
UPDATE public.account_deletion_requests
SET status = 'completed',
    deletion_report = deletion_report || '{"execution_status":"completed"}'::jsonb
WHERE requester_user_id = '91000000-0000-4000-8000-000000000001';
SELECT ok(
  public.claim_account_deletion_execution(
    (SELECT id FROM public.account_deletion_requests
     WHERE requester_user_id = '91000000-0000-4000-8000-000000000001'
     ORDER BY requested_at DESC LIMIT 1),
    '91000000-0000-4000-8000-000000000001',
    now()
  ) = false,
  'completed execution cannot be reclaimed'
);
RESET ROLE;

-- Seed audit rows that must survive removal of the source shop and owner.
INSERT INTO public.appointment_history (
  barbershop_id, appointment_id, event_type, actor_user_id,
  actor_type, actor_name, old_values, new_values
) VALUES (
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  'deleted',
  '91000000-0000-4000-8000-000000000001',
  'authenticated',
  'Deletion Audit Owner',
  '{"customer_name":"Synthetic Customer"}'::jsonb,
  NULL
);

INSERT INTO public.barbershop_status_history (
  barbershop_id, previous_is_active, new_is_active, reason, actor_user_id
) VALUES (
  '92000000-0000-4000-8000-000000000001',
  true,
  false,
  'Synthetic audit fixture',
  '91000000-0000-4000-8000-000000000001'
);

DELETE FROM public.barbershops
WHERE id = '92000000-0000-4000-8000-000000000001';
DELETE FROM auth.users
WHERE id = '91000000-0000-4000-8000-000000000001';

SELECT is(
  (SELECT count(*)::int FROM public.account_deletion_requests
   WHERE id = (SELECT id FROM public.account_deletion_requests
               ORDER BY requested_at DESC LIMIT 1)),
  1,
  'deletion request survives removal of its shop and auth user'
);
SELECT is(
  (SELECT barbershop_name FROM public.account_deletion_requests
   ORDER BY requested_at DESC LIMIT 1),
  'Deletion Audit Test Shop',
  'barbershop name snapshot remains after source deletion'
);
SELECT is(
  (SELECT barbershop_slug FROM public.account_deletion_requests
   ORDER BY requested_at DESC LIMIT 1),
  'deletion-audit-test-shop',
  'barbershop slug snapshot remains after source deletion'
);
SELECT is(
  (SELECT count(*)::int FROM public.appointment_history
   WHERE appointment_id = '93000000-0000-4000-8000-000000000001'
     AND barbershop_id IS NULL
     AND actor_user_id IS NULL),
  1,
  'appointment audit row survives with detached shop and anonymized actor'
);
SELECT is(
  (SELECT count(*)::int FROM public.barbershop_status_history
   WHERE reason = 'Synthetic audit fixture' AND barbershop_id IS NULL AND actor_user_id IS NULL),
  1,
  'barbershop status audit row survives with detached shop and anonymized actor'
);

SELECT * FROM finish();
ROLLBACK;
