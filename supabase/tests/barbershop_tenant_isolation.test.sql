-- Cross-tenant isolation regression tests for the real BarberCircuit RLS policies.
-- Runs only against the disposable local Supabase database in GitHub Actions.
-- All identities and business records are synthetic; the transaction is rolled back.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

-- Two independent owners and two independent shops.
INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES
  ('81000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'tenant-owner-a@example.test', '', now(), '{}'::jsonb, '{"full_name":"Tenant Owner A"}'::jsonb),
  ('81000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'tenant-owner-b@example.test', '', now(), '{}'::jsonb, '{"full_name":"Tenant Owner B"}'::jsonb);

INSERT INTO public.barbershops (id, name, slug, owner_user_id, is_active) VALUES
  ('82000000-0000-4000-8000-000000000001', 'Tenant Shop A', 'tenant-shop-a-test', '81000000-0000-4000-8000-000000000001', true),
  ('82000000-0000-4000-8000-000000000002', 'Tenant Shop B', 'tenant-shop-b-test', '81000000-0000-4000-8000-000000000002', true);

INSERT INTO public.services (id, barbershop_id, name, active) VALUES
  ('83000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Service A', true),
  ('83000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Service B public', true),
  ('83000000-0000-4000-8000-000000000003', '82000000-0000-4000-8000-000000000002', 'Service B private', false);

INSERT INTO public.barbers (id, barbershop_id, name, active) VALUES
  ('84000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Barber A', true),
  ('84000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Barber B public', true),
  ('84000000-0000-4000-8000-000000000003', '82000000-0000-4000-8000-000000000002', 'Barber B private', false);

-- The appointment trigger validates each fixture against an explicit monthly
-- availability record and the mandatory five-minute post-appointment interval. Jan 10, 2035 is
-- Wednesday (3) and Jan 11, 2035 is Thursday (4), in São Paulo local time.
INSERT INTO public.barber_weekly_hours (
  barbershop_id, barber_id, day_of_week, start_time, end_time
) VALUES
  ('82000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', 3, '08:00', '18:00'),
  ('82000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', 4, '08:00', '18:00');

INSERT INTO public.barber_daily_availability (
  barbershop_id, barber_id, available_date, is_available, intervals
) VALUES
  ('82000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', '2035-01-10', true, '[{"start_time":"08:00","end_time":"18:00"}]'::jsonb),
  ('82000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', '2035-01-11', true, '[{"start_time":"08:00","end_time":"18:00"}]'::jsonb);

INSERT INTO public.customers (id, barbershop_id, name, email) VALUES
  ('85000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Customer A', 'customer-a@example.test'),
  ('85000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Customer B', 'customer-b@example.test');

-- Seed appointments as the migration owner so history rows exist before RLS checks.
INSERT INTO public.appointments (
  id, barbershop_id, customer_id, barber_id, service_id, starts_at, ends_at, status, price
) VALUES
  ('86000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '85000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '2035-01-10 12:00:00+00', '2035-01-10 12:30:00+00', 'confirmado', 40),
  ('86000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', '85000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', '83000000-0000-4000-8000-000000000002', '2035-01-11 12:00:00+00', '2035-01-11 12:30:00+00', 'confirmado', 50);

INSERT INTO public.expenses (id, barbershop_id, description, amount) VALUES
  ('87000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Expense A', 10),
  ('87000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Expense B', 20);

-- Both owners can read the public active catalog by design. Inactive catalog
-- entries and all private operational/financial records remain tenant-scoped.
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000001', true);
END $$;

SELECT is((SELECT count(*)::int FROM public.services WHERE id = '83000000-0000-4000-8000-000000000001'), 1, 'owner A reads own service');
SELECT is((SELECT count(*)::int FROM public.services WHERE id = '83000000-0000-4000-8000-000000000002'), 1, 'active service B remains publicly visible by design');
SELECT is((SELECT count(*)::int FROM public.services WHERE id = '83000000-0000-4000-8000-000000000003'), 0, 'owner A cannot read inactive private service B');
SELECT is((SELECT count(*)::int FROM public.barbers WHERE id = '84000000-0000-4000-8000-000000000001'), 1, 'owner A reads own barber');
SELECT is((SELECT count(*)::int FROM public.barbers WHERE id = '84000000-0000-4000-8000-000000000002'), 1, 'active barber B remains publicly visible by design');
SELECT is((SELECT count(*)::int FROM public.barbers WHERE id = '84000000-0000-4000-8000-000000000003'), 0, 'owner A cannot read inactive private barber B');

SELECT is((SELECT count(*)::int FROM public.customers), 1, 'owner A reads only customers from shop A');
SELECT is((SELECT count(*)::int FROM public.appointments), 1, 'owner A reads only appointments from shop A');
SELECT is((SELECT count(*)::int FROM public.expenses), 1, 'owner A reads only expenses from shop A');
SELECT is((SELECT count(*)::int FROM public.appointment_history), 1, 'owner A reads only appointment history from shop A');

-- Cross-tenant INSERT attempts must be rejected by the actual WITH CHECK policies.
SELECT throws_ok(
  $$ INSERT INTO public.services (barbershop_id, name) VALUES ('82000000-0000-4000-8000-000000000002', 'Unauthorized service') $$,
  '42501', NULL, 'owner A cannot create a service in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.barbers (barbershop_id, name) VALUES ('82000000-0000-4000-8000-000000000002', 'Unauthorized barber') $$,
  '42501', NULL, 'owner A cannot create a barber in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.customers (barbershop_id, name) VALUES ('82000000-0000-4000-8000-000000000002', 'Unauthorized customer') $$,
  '42501', NULL, 'owner A cannot create a customer in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.appointments (barbershop_id, starts_at, ends_at) VALUES ('82000000-0000-4000-8000-000000000002', '2035-01-12 12:00:00+00', '2035-01-12 12:30:00+00') $$,
  '42501', NULL, 'owner A cannot create an appointment in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.expenses (barbershop_id, description, amount) VALUES ('82000000-0000-4000-8000-000000000002', 'Unauthorized expense', 99) $$,
  '42501', NULL, 'owner A cannot create an expense in shop B'
);

-- Cross-tenant UPDATE and DELETE attempts must leave the other tenant's
-- records unchanged. Each assertion runs as a top-level pgTAP statement.
UPDATE public.customers SET name = 'Hacked by A' WHERE id = '85000000-0000-4000-8000-000000000002';
DELETE FROM public.customers WHERE id = '85000000-0000-4000-8000-000000000002';

UPDATE public.appointments SET price = price + 1 WHERE id = '86000000-0000-4000-8000-000000000002';
DELETE FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002';

UPDATE public.expenses SET amount = 999 WHERE id = '87000000-0000-4000-8000-000000000002';
DELETE FROM public.expenses WHERE id = '87000000-0000-4000-8000-000000000002';

-- The owner A session correctly cannot see shop B rows, so verify their
-- unchanged state after resetting to the migration/test role.
RESET ROLE;
SELECT is((SELECT name FROM public.customers WHERE id = '85000000-0000-4000-8000-000000000002'), 'Customer B', 'owner A cannot update customer B');
SELECT is((SELECT count(*)::int FROM public.customers WHERE id = '85000000-0000-4000-8000-000000000002'), 1, 'owner A cannot delete customer B');
SELECT is((SELECT price FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002'), 50::numeric, 'owner A cannot update appointment B');
SELECT is((SELECT count(*)::int FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002'), 1, 'owner A cannot delete appointment B');
SELECT is((SELECT amount FROM public.expenses WHERE id = '87000000-0000-4000-8000-000000000002'), 20::numeric, 'owner A cannot update expense B');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE id = '87000000-0000-4000-8000-000000000002'), 1, 'owner A cannot delete expense B');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000001', true);

-- Changing an owned row so it belongs to another tenant must fail WITH CHECK.
SELECT throws_ok(
  $$ UPDATE public.customers SET barbershop_id = '82000000-0000-4000-8000-000000000002' WHERE id = '85000000-0000-4000-8000-000000000001' $$,
  '42501', NULL, 'owner A cannot move an owned customer into shop B'
);
SELECT throws_ok(
  $$ UPDATE public.expenses SET barbershop_id = '82000000-0000-4000-8000-000000000002' WHERE id = '87000000-0000-4000-8000-000000000001' $$,
  '42501', NULL, 'owner A cannot move an owned expense into shop B'
);

-- Repeat the private-data visibility checks from owner B's perspective.
DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000002', true);
END $$;
SELECT is((SELECT count(*)::int FROM public.customers), 1, 'owner B reads only customers from shop B');
SELECT is((SELECT count(*)::int FROM public.appointments), 1, 'owner B reads only appointments from shop B');
SELECT is((SELECT count(*)::int FROM public.expenses), 1, 'owner B reads only expenses from shop B');
SELECT is((SELECT count(*)::int FROM public.appointment_history), 1, 'owner B reads only appointment history from shop B');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
