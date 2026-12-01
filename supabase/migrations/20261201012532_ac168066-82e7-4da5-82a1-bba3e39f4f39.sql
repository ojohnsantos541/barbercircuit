SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- UTC timestamp arithmetic is immutable; timestamptz + interval is not.
-- The existing no-overlap constraint and advisory-lock triggers remain intact.
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_no_overlapping_with_gap
  EXCLUDE USING gist (
    barber_id WITH =,
    tsrange(
      starts_at AT TIME ZONE 'UTC',
      (ends_at AT TIME ZONE 'UTC') + interval '5 minutes',
      '[)'
    ) WITH &&
  ) WHERE (status <> 'cancelado' AND barber_id IS NOT NULL);
COMMENT ON CONSTRAINT appointments_no_overlapping_with_gap ON public.appointments IS
  'Atomic protection for all booking writers, updates and reactivations; enforces a five-minute gap. Rollback: drop this constraint only, retaining appointments_no_overlapping_active.';