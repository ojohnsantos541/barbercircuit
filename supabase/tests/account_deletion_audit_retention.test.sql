-- Retention regression tests use synthetic records only and roll back all changes.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

INSERT INTO public.account_deletion_requests (
  id, requester_user_id, barbershop_id, status, requested_at, reviewed_at,
  completed_at, resolution_note, barbershop_name, barbershop_slug,
  deletion_started_at, deletion_report, details_expires_at
) VALUES
(
  '94000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000001',
  '92000000-0000-4000-8000-000000000001',
  'completed', now() - interval '8 months', now() - interval '8 months',
  now() - interval '7 months', 'Synthetic personal note',
  'Synthetic Shop', 'synthetic-shop', now() - interval '7 months',
  '{"execution_status":"completed","completed_steps":["remove_profile"]}'::jsonb,
  now() - interval '1 day'
),
(
  '94000000-0000-4000-8000-000000000002',
  '91000000-0000-4000-8000-000000000002',
  '92000000-0000-4000-8000-000000000002',
  'completed', now() - interval '8 months', now() - interval '8 months',
  now() - interval '7 months', 'Held synthetic note',
  'Held Synthetic Shop', 'held-synthetic-shop', now() - interval '7 months',
  '{"execution_status":"completed","completed_steps":["remove_profile"]}'::jsonb,
  now() - interval '1 day'
),
(
  '94000000-0000-4000-8000-000000000003',
  '91000000-0000-4000-8000-000000000003',
  '92000000-0000-4000-8000-000000000003',
  'under_review', now() - interval '8 months', now() - interval '8 months',
  NULL, 'Unresolved synthetic note',
  'Unresolved Synthetic Shop', 'unresolved-synthetic-shop', now() - interval '7 months',
  '{"execution_status":"failed","failure_step":"remove_profile"}'::jsonb,
  NULL
);

UPDATE public.account_deletion_requests
SET retention_hold_until = now() + interval '30 days',
    retention_hold_reason = 'Synthetic legal review fixture'
WHERE id = '94000000-0000-4000-8000-000000000002';

SELECT is(
  private.purge_expired_account_deletion_audit_details(now()),
  1,
  'purge scrubs only the expired terminal request without an active hold'
);

SELECT ok(
  (SELECT requester_user_id IS NULL
      AND barbershop_id IS NULL
      AND barbershop_name IS NULL
      AND barbershop_slug IS NULL
      AND resolution_note IS NULL
      AND deletion_started_at IS NULL
      AND details_purged_at IS NOT NULL
      AND deletion_report->>'details_purged' = 'true'
      AND deletion_report->>'retention_period_months' = '6'
   FROM public.account_deletion_requests
   WHERE id = '94000000-0000-4000-8000-000000000001'),
  'expired detailed data is scrubbed while a minimal receipt remains'
);

SELECT ok(
  (SELECT requester_user_id IS NOT NULL
      AND barbershop_name = 'Held Synthetic Shop'
      AND retention_hold_until > now()
      AND details_purged_at IS NULL
   FROM public.account_deletion_requests
   WHERE id = '94000000-0000-4000-8000-000000000002'),
  'an active time-bounded hold prevents scrubbing'
);

SELECT ok(
  (SELECT requester_user_id IS NOT NULL
      AND resolution_note = 'Unresolved synthetic note'
      AND details_purged_at IS NULL
   FROM public.account_deletion_requests
   WHERE id = '94000000-0000-4000-8000-000000000003'),
  'unresolved requests are never purged automatically'
);

SELECT is(
  private.purge_expired_account_deletion_audit_details(now()),
  0,
  'the purge is idempotent and does not scrub the same receipt twice'
);

SELECT * FROM finish();
ROLLBACK;
