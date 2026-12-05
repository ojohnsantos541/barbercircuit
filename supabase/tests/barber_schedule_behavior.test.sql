-- Functional regression tests for BarberCircuit scheduling.
-- Runs only against the disposable local Supabase database used by CI.
-- Synthetic fixtures are rolled back at the end.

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
  'schedule-owner@example.test',
  '',
  now(),
  '{}'::jsonb,
  '{"full_name":"Schedule Test Owner"}'::jsonb
);

INSERT INTO public.barbershops (id, name, slug, owner_user_id, is_active)
VALUES (
  '92000000-0000-4000-8000-000000000001',
  'Schedule Test Shop',
  'schedule-test-shop',
  '91000000-0000-4000-8000-000000000001',
  true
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

-- Jan 10, 2035 is Wednesday. The configured opening and closing times are
-- intentionally off-grid so the five-minute rounding rules are exercised.
INSERT INTO public.barber_weekly_hours (
  barbershop_id, barber_id, day_of_week, start_time, end_time
) VALUES (
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  3,
  '08:02',
  '12:02'
);

SELECT ok(
  public.barber_is_available_for_interval(
    '93000000-0000-4000-8000-000000000001',
    '2035-01-10 11:05:00+00',
    '2035-01-10 11:40:00+00'
  ),
  'weekly opening rounds up to 08:05 and allows a valid 35-minute interval'
);

SELECT ok(
  NOT public.barber_is_available_for_interval(
    '93000000-0000-4000-8000-000000000001',
    '2035-01-10 11:00:00+00',
    '2035-01-10 11:35:00+00'
  ),
  'a slot before the rounded opening time is rejected'
);

SELECT is(
  (SELECT min(slot_time) FROM public.get_public_booking_slots(
    'schedule-test-shop',
    '93000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001',
    '2035-01-10'
  )),
  '08:05',
  'public availability begins at the first five-minute slot after opening'
);

SELECT is(
  (SELECT max(slot_time) FROM public.get_public_booking_slots(
    'schedule-test-shop',
    '93000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001',
    '2035-01-10'
  )),
  '11:25',
  'last slot leaves the full service duration and five-minute buffer before closing'
);

-- Existing appointment: 09:00-09:30 local time.
INSERT INTO public.appointments (
  id, barbershop_id, customer_id, barber_id, service_id,
  starts_at, ends_at, status, price
) VALUES (
  '96000000-0000-4000-8000-000000000001',
  '92000000-0000-4000-8000-000000000001',
  '95000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  '94000000-0000-4000-8000-000000000001',
  '2035-01-10 12:00:00+00',
  '2035-01-10 12:30:00+00',
  'confirmado',
  50
);

SELECT is(
  (
    SELECT min(slot_time)
    FROM public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      '2035-01-10'
    )
    WHERE slot_time >= '09:00'
  ),
  '09:35',
  'availability resumes only after the appointment and its five-minute buffer'
);

-- One-off block: 10:00-10:30 local time.
INSERT INTO public.barber_time_blocks (
  barbershop_id, barber_id, starts_at, ends_at, reason
) VALUES (
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  '2035-01-10 13:00:00+00',
  '2035-01-10 13:30:00+00',
  'Synthetic test block'
);

SELECT is(
  (
    SELECT min(slot_time)
    FROM public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      '2035-01-10'
    )
    WHERE slot_time >= '10:00'
  ),
  '10:35',
  'availability resumes only after a time block and its five-minute buffer'
);

-- A daily override takes precedence over weekly hours and uses the same grid.
INSERT INTO public.barber_daily_availability (
  barbershop_id, barber_id, available_date, is_available, intervals
) VALUES (
  '92000000-0000-4000-8000-000000000001',
  '93000000-0000-4000-8000-000000000001',
  '2035-01-11',
  true,
  '[{"start_time":"09:02","end_time":"11:02"}]'::jsonb
);

SELECT is(
  (
    SELECT min(slot_time)
    FROM public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      '2035-01-11'
    )
  ),
  '09:05',
  'daily override rounds its opening up to the next five-minute slot'
);

SELECT is(
  (
    SELECT max(slot_time)
    FROM public.get_public_booking_slots(
      'schedule-test-shop',
      '93000000-0000-4000-8000-000000000001',
      '94000000-0000-4000-8000-000000000001',
      '2035-01-11'
    )
  ),
  '10:25',
  'daily override rounds its closing down and preserves service plus buffer'
);

-- Exercise the real authenticated booking RPC and verify the gap is enforced.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '91000000-0000-4000-8000-000000000001', true);

SELECT is(
  (SELECT count(*)::int FROM public.create_customer_booking(
    'schedule-test-shop',
    '93000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001',
    '2035-01-10',
    '10:35',
    'Schedule Test Customer',
    '11999990000'
  )),
  1,
  'authenticated booking RPC creates an appointment at an available five-minute slot'
);

SELECT throws_ok(
  $$ SELECT * FROM public.create_customer_booking(
    'schedule-test-shop',
    '93000000-0000-4000-8000-000000000001',
    '94000000-0000-4000-8000-000000000001',
    '2035-01-10',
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
