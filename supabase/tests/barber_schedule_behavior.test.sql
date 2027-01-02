-- Functional regression tests for BarberCircuit scheduling.
-- Runs only against the disposable local Supabase database used by CI.
-- Synthetic fixtures are rolled back at the end.

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

CREATE TEMP TABLE schedule_test_dates ON COMMIT DROP AS
SELECT (date_trunc(
  'week',
  (((now() AT TIME ZONE 'America/Manaus')::date + 10)::timestamp)
)::date + 2)::date AS work_date;

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES (
  '91000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'schedule-owner@example.test',
  '',
  now(),
  '{}'::jsonb,
  '{"full_name":"Schedule Test Owner"}'::jsonb
);

INSERT INTO public.barbershops (id, name, slug, owner_user_id, is_active, timezone)
VALUES (
  '92000000-0000-4000-8000-000000000001',
  'Schedule Test Shop',
  'schedule-test-shop',
  '91000000-0000-4000-8000-000000000001',
  true,
  'America/Manaus'
);

INSERT INTO public.barbers (id, barbershop_id, name, active)
VALUES (
  '93000000-0000-4000-8000-000000000001',
  '92000000-0000-4000-8000-000000000001',
  'Schedule Test Barber',
  true
);

INSERT INTO public.services (id, barbershop_id, name, duration_minutes, price, active)
VALUES (
  '94000000-0000-4000-8000-000000000001',
  '92000000-0000-4000-8000-000000000001',
  '30-minute service',
  30,
  50,
  true
);

INSERT INTO public.customers (id, barbershop_id, name)
VALUES (
  '95000000-0000-4000-8000-000000000001',
  '92000000-0000-4000-8000-000000000001',
  'Schedule Test Customer'
);

-- Weekly hours are retained as configuration, but each bookable date must
-- have an explicit monthly-calendar availability record.
INSERT INTO public.barber_weekly_hours (
  barbershop_id, barber_id, day_of_week, start_time, end_time
)
SELECT
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  extract(dow FROM work_date)::integer,
  '08:02',
  '12:02'
FROM schedule_test_dates;

INSERT INTO public.barber_daily_availability (
  barbershop_id, barber_id, available_date, is_available, intervals
)
SELECT
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  work_date,
  true,
  '[{"start_time":"08:02","end_time":"12:02"}]'::jsonb
FROM schedule_test_dates;

SELECT ok(
  (
    SELECT public.barber_is_available_for_interval(
      '93000000-0000-4000-8000-000000000001',
      (work_date + time '08:05') AT TIME ZONE 'America/Manaus',
      (work_date + time '08:40') AT TIME ZONE 'America/Manaus'
    )
    FROM schedule_test_dates
  ),
  'daily availability rounds opening up to 08:05 and allows a valid 35-minute interval'
);

SELECT ok(
  (
    SELECT NOT public.barber_is_available_for_interval(
      '93000000-0000-4000-8000-000000000001',
      (work_date + time '08:00') AT TIME ZONE 'America/Manaus',
      (work_date + time '08:35') AT TIME ZONE 'America/Manaus'
    )
    FROM schedule_test_dates
  ),
  'a slot before the rounded opening time is rejected'
);

SELECT is(
  (
    SELECT min(slot_time)
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date
    )
  ),
  '08:05',
  'public availability begins at the first five-minute slot after opening'
);

SELECT is(
  (
    SELECT max(slot_time)
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date
    )
  ),
  '11:25',
  'last slot leaves the full service duration and five-minute buffer before closing'
);

-- A later date has weekly hours but no monthly-calendar record. It must remain
-- pending and unavailable, matching the availability screen's status.
SELECT ok(
  (
    SELECT NOT public.barber_is_available_for_interval(
      '93000000-0000-4000-8000-000000000001',
      ((work_date + 7) + time '08:05') AT TIME ZONE 'America/Manaus',
      ((work_date + 7) + time '08:40') AT TIME ZONE 'America/Manaus'
    )
    FROM schedule_test_dates
  ),
  'a date without a monthly availability record stays unavailable even when weekly hours exist'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date + 7
    )
  ),
  0,
  'public booking offers no slots on a pending monthly-calendar date'
);

-- Existing appointment: 09:00-09:30 local time.
INSERT INTO public.appointments (
  id, barbershop_id, customer_id, barber_id, service_id,
  starts_at, ends_at, status, price
)
SELECT
  '96000000-0000-4000-8000-000000000001',
  '92000000-0000-4000-8000-000000000001',
  '95000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  '94000000-0000-4000-8000-000000000001',
  (work_date + time '09:00') AT TIME ZONE 'America/Manaus',
  (work_date + time '09:30') AT TIME ZONE 'America/Manaus',
  'confirmado',
  50
FROM schedule_test_dates;

SELECT is(
  (
    SELECT min(slot_time)
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date
    )
    WHERE slot_time >= '09:00'
  ),
  '09:35',
  'availability resumes only after the appointment and its five-minute buffer'
);

-- One-off block: 10:00-10:30 local time.
INSERT INTO public.barber_time_blocks (
  barbershop_id, barber_id, starts_at, ends_at, reason
)
SELECT
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  (work_date + time '10:00') AT TIME ZONE 'America/Manaus',
  (work_date + time '10:30') AT TIME ZONE 'America/Manaus',
  'Synthetic test block'
FROM schedule_test_dates;

SELECT is(
  (
    SELECT min(slot_time)
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date
    )
    WHERE slot_time >= '10:00'
  ),
  '10:30',
  'availability resumes when the time block ends'
);

-- A daily override on the next date uses the same five-minute grid.
INSERT INTO public.barber_daily_availability (
  barbershop_id, barber_id, available_date, is_available, intervals
)
SELECT
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  work_date + 1,
  true,
  '[{"start_time":"09:02","end_time":"11:02"}]'::jsonb
FROM schedule_test_dates;

SELECT is(
  (
    SELECT min(slot_time)
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date + 1
    )
  ),
  '09:05',
  'daily override rounds its opening up to the next five-minute slot'
);

SELECT is(
  (
    SELECT max(slot_time)
    FROM schedule_test_dates d
    CROSS JOIN LATERAL public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      d.work_date + 1
    )
  ),
  '10:25',
  'daily override rounds its closing down and preserves service plus buffer'
);

-- Preserve the dynamic date in a session setting before switching roles.
SELECT set_config('barbercircuit.test_work_date', (SELECT work_date::text FROM schedule_test_dates), true);

-- Exercise the real authenticated booking RPC and verify the gap is enforced.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.create_customer_booking(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      current_setting('barbercircuit.test_work_date')::date,
      '10:35',
      'Schedule Test Customer',
      '11999990000'
    )
  ),
  1,
  'authenticated booking RPC creates an appointment at an available five-minute slot'
);

SELECT is(
  (
    SELECT max(starts_at)
    FROM public.appointments
    WHERE barbershop_id = '92000000-0000-4000-8000-000000000001'
      AND customer_id = '95000000-0000-4000-8000-000000000001'
  ),
  (
    (current_setting('barbercircuit.test_work_date')::date + time '10:35')
      AT TIME ZONE 'America/Manaus'
  ),
  'booking RPC stores the Manaus local wall time as the correct UTC instant'
);

SELECT throws_ok(
  $$ SELECT * FROM public.create_customer_booking(
    'schedule-test-shop',
    '93000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001',
    current_setting('barbercircuit.test_work_date')::date,
    '11:05',
    'Schedule Test Customer',
    '11999990000'
  ) $$,
  '23P01',
  NULL,
  'booking RPC rejects a next appointment that violates the five-minute gap'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
