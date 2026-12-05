-- End-to-end database journey: confirmed customer registration -> public slots -> booking.
-- Uses synthetic identities and a rolling date within the booking horizon.
-- Everything is rolled back; this test never touches production data.

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

CREATE TEMP TABLE journey_date ON COMMIT DROP AS
SELECT ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 10)::date AS booking_date;

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES (
  '81000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'journey-customer@example.test',
  '',
  now(),
  '{}'::jsonb,
  '{"full_name":"Journey Customer"}'::jsonb
), (
  '81000000-0000-4000-8000-000000000002',
  'authenticated',
  'authenticated',
  'journey-owner@example.test',
  '',
  now(),
  '{}'::jsonb,
  '{"full_name":"Journey Shop Owner"}'::jsonb
);

INSERT INTO public.barbershops (id, name, slug, owner_user_id, is_active)
VALUES (
  '82000000-0000-4000-8000-000000000001',
  'Booking Journey Shop',
  'booking-journey-shop',
  '81000000-0000-4000-8000-000000000002',
  true
);

INSERT INTO public.barbers (id, barbershop_id, name, active)
VALUES (
  '83000000-0000-4000-8000-000000000001',
  '82000000-0000-4000-8000-000000000001',
  'Journey Barber',
  true
);

INSERT INTO public.services (id, barbershop_id, name, duration_minutes, price, active)
VALUES (
  '84000000-0000-4000-8000-000000000001',
  '82000000-0000-4000-8000-000000000001',
  'Journey Service',
  30,
  50,
  true
);

INSERT INTO public.barber_daily_availability (
  barbershop_id, barber_id, available_date, is_available, intervals
)
SELECT
  '82000000-0000-4000-8000-000000000001',
  '83000000-0000-4000-8000-000000000001',
  booking_date,
  true,
  '[{"start_time":"09:00","end_time":"12:00"}]'::jsonb
FROM journey_date;

SELECT set_config(
  'barbercircuit.journey_booking_date',
  (SELECT booking_date::text FROM journey_date),
  true
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000001', true);

SELECT is(
  (SELECT status FROM public.ensure_my_customer_registration(
    'booking-journey-shop',
    'Journey Customer',
    '11988887777'
  )),
  'created',
  'a confirmed customer account registers in the barbershop'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.get_public_booking_slots(
      'booking-journey-shop',
      '83000000-0000-4000-8000-000000000001',
      '84000000-0000-4000-8000-000000000001',
      current_setting('barbercircuit.journey_booking_date')::date
    )
    WHERE slot_time = '10:00'
  ),
  1,
  'the configured public calendar offers the requested five-minute-grid slot'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.create_customer_booking(
      'booking-journey-shop',
      '83000000-0000-4000-8000-000000000001',
      '84000000-0000-4000-8000-000000000001',
      current_setting('barbercircuit.journey_booking_date')::date,
      '10:00',
      'Journey Customer',
      '11988887777'
    )
  ),
  1,
  'the registered customer completes a booking through the authenticated RPC'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.appointments a
    JOIN public.customers c ON c.id = a.customer_id
    WHERE c.user_id = '81000000-0000-4000-8000-000000000001'
      AND a.barber_id = '83000000-0000-4000-8000-000000000001'
      AND a.service_id = '84000000-0000-4000-8000-000000000001'
  ),
  1,
  'the appointment is linked to the same customer account created during registration'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.customers
    WHERE barbershop_id = '82000000-0000-4000-8000-000000000001'
      AND user_id = '81000000-0000-4000-8000-000000000001'
  ),
  1,
  'registration and booking reuse one customer profile instead of creating duplicates'
);

SELECT is(
  (
    SELECT min(slot_time)
    FROM public.get_public_booking_slots(
      'booking-journey-shop',
      '83000000-0000-4000-8000-000000000001',
      '84000000-0000-4000-8000-000000000001',
      current_setting('barbercircuit.journey_booking_date')::date
    )
    WHERE slot_time >= '10:00'
  ),
  '10:35',
  'the next available slot respects the service duration and five-minute buffer'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
