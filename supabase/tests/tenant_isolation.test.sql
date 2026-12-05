-- Tenant-isolation regression tests for owner-facing data.
-- All fixtures are synthetic and this test runs only in the disposable local
-- Supabase stack used by GitHub Actions. The transaction is rolled back.

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

-- Two independent owners and two shops.
INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES
  ('81000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'tenant-owner-a@example.test', '', now(), '{}'::jsonb, '{"full_name":"Tenant Owner A"}'::jsonb),
  ('81000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'tenant-owner-b@example.test', '', now(), '{}'::jsonb, '{"full_name":"Tenant Owner B"}'::jsonb);

INSERT INTO public.barbershops (id, name, slug, owner_user_id, is_active) VALUES
  ('82000000-0000-4000-8000-000000000001', 'Tenant Shop A', 'tenant-isolation-shop-a', '81000000-0000-4000-8000-000000000001', true),
  ('82000000-0000-4000-8000-000000000002', 'Tenant Shop B', 'tenant-isolation-shop-b', '81000000-0000-4000-8000-000000000002', true);

INSERT INTO public.services (id, barbershop_id, name, duration_minutes, price, active) VALUES
  ('83000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Service A', 30, 40, true),
  ('83000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Service B', 30, 50, true);
INSERT INTO public.barbers (id, barbershop_id, name, active) VALUES
  ('84000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Barber A', true),
  ('84000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Barber B', true);
INSERT INTO public.customers (id, barbershop_id, name, phone, email) VALUES
  ('85000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Customer A', '11911110001', 'customer-a@example.test'),
  ('85000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Customer B', '11911110002', 'customer-b@example.test');

-- The appointment trigger requires an explicit monthly availability record.
-- Weekly hours remain seeded separately for the tenant-isolation assertions.
INSERT INTO public.barber_weekly_hours (
  id, barbershop_id, barber_id, day_of_week, start_time, end_time
) VALUES
  ('88000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', 1, '09:00', '12:00'),
  ('88000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', 1, '09:00', '12:00');

INSERT INTO public.barber_daily_availability (
  barbershop_id, barber_id, available_date, is_available, intervals
)
SELECT
  v.shop_id,
  v.barber_id,
  (date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo') + interval '7 days')::date,
  true,
  '[{"start_time":"09:00","end_time":"12:00"}]'::jsonb
FROM (VALUES
  ('82000000-0000-4000-8000-000000000001'::uuid, '84000000-0000-4000-8000-000000000001'::uuid),
  ('82000000-0000-4000-8000-000000000002'::uuid, '84000000-0000-4000-8000-000000000002'::uuid)
) AS v(shop_id, barber_id);

INSERT INTO public.appointments (
  id, barbershop_id, customer_id, barber_id, service_id,
  starts_at, ends_at, status, price
) VALUES
  ('86000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001',
   '85000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001',
   '83000000-0000-4000-8000-000000000001', ((date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo') + interval '7 days 9 hours') AT TIME ZONE 'America/Sao_Paulo'), ((date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo') + interval '7 days 9 hours 30 minutes') AT TIME ZONE 'America/Sao_Paulo'), 'confirmado', 40),
  ('86000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002',
   '85000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002',
   '83000000-0000-4000-8000-000000000002', ((date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo') + interval '7 days 9 hours') AT TIME ZONE 'America/Sao_Paulo'), ((date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo') + interval '7 days 9 hours 30 minutes') AT TIME ZONE 'America/Sao_Paulo'), 'confirmado', 50);

INSERT INTO public.expenses (id, barbershop_id, description, category, amount, expense_date) VALUES
  ('87000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', 'Expense A', 'supplies', 10, current_date),
  ('87000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', 'Expense B', 'supplies', 20, current_date);

-- Schedule tables may be absent in older migration histories; these tests
-- intentionally fail the CI schema setup rather than silently skip coverage.
INSERT INTO public.barber_time_blocks (
  id, barbershop_id, barber_id, starts_at, ends_at, reason
) VALUES
  ('89000000-0000-4000-8000-000000000001', '82000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000001', now() + interval '4 days', now() + interval '4 days 1 hour', 'Block A'),
  ('89000000-0000-4000-8000-000000000002', '82000000-0000-4000-8000-000000000002', '84000000-0000-4000-8000-000000000002', now() + interval '5 days', now() + interval '5 days 1 hour', 'Block B');

-- Confirm RLS is enabled on every owner-private table covered here.
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.customers'::regclass), 'RLS enabled on customers');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.appointments'::regclass), 'RLS enabled on appointments');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.expenses'::regclass), 'RLS enabled on expenses');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.barber_weekly_hours'::regclass), 'RLS enabled on barber_weekly_hours');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.barber_time_blocks'::regclass), 'RLS enabled on barber_time_blocks');

-- Owner A: can see and mutate own private records, but cannot read or mutate B.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000001', true);
SELECT is((SELECT count(*)::int FROM public.customers), 1, 'owner A sees only their customers');
SELECT is((SELECT count(*)::int FROM public.appointments), 1, 'owner A sees only their appointments');
SELECT is((SELECT count(*)::int FROM public.expenses), 1, 'owner A sees only their financial expenses');
SELECT is((SELECT count(*)::int FROM public.barber_weekly_hours), 1, 'owner A sees only their weekly schedules');
SELECT is((SELECT count(*)::int FROM public.barber_time_blocks), 1, 'owner A sees only their time blocks');

SELECT is((SELECT count(*)::int FROM public.customers WHERE id = '85000000-0000-4000-8000-000000000002'), 0, 'owner A cannot read customer B');
SELECT is((SELECT count(*)::int FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002'), 0, 'owner A cannot read appointment B');
SELECT is((SELECT count(*)::int FROM public.expenses WHERE id = '87000000-0000-4000-8000-000000000002'), 0, 'owner A cannot read expense B');
SELECT is((SELECT count(*)::int FROM public.barber_weekly_hours WHERE id = '88000000-0000-4000-8000-000000000002'), 0, 'owner A cannot read schedule B');
SELECT is((SELECT count(*)::int FROM public.barber_time_blocks WHERE id = '89000000-0000-4000-8000-000000000002'), 0, 'owner A cannot read time block B');

UPDATE public.customers SET name = 'Hacked by A' WHERE id = '85000000-0000-4000-8000-000000000002';
SELECT is((SELECT name FROM public.customers WHERE id = '85000000-0000-4000-8000-000000000002'), NULL, 'owner A cannot update or read customer B');
DELETE FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002';
SELECT is((SELECT count(*)::int FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002'), 0, 'owner A cannot delete or read appointment B');
UPDATE public.expenses SET amount = 0 WHERE id = '87000000-0000-4000-8000-000000000002';

-- The owner can update records belonging to their own shop.
UPDATE public.barber_weekly_hours
SET end_time = '11:30'
WHERE id = '88000000-0000-4000-8000-000000000001';
UPDATE public.barber_time_blocks
SET reason = 'Block A updated'
WHERE id = '89000000-0000-4000-8000-000000000001';

-- Attempts to update and delete the other shop's weekly hours and time blocks
-- must affect zero rows under owner A's authenticated role.
UPDATE public.barber_weekly_hours
SET end_time = '17:00'
WHERE id = '88000000-0000-4000-8000-000000000002';
DELETE FROM public.barber_weekly_hours
WHERE id = '88000000-0000-4000-8000-000000000002';
UPDATE public.barber_time_blocks
SET reason = 'Hacked by A'
WHERE id = '89000000-0000-4000-8000-000000000002';
DELETE FROM public.barber_time_blocks
WHERE id = '89000000-0000-4000-8000-000000000002';

-- Check the actual stored values as the migration-test database owner, after
-- attempting writes under owner A's authenticated role.
RESET ROLE;
SELECT is((SELECT name FROM public.customers WHERE id = '85000000-0000-4000-8000-000000000002'), 'Customer B', 'owner A cannot update customer B');
SELECT is((SELECT count(*)::int FROM public.appointments WHERE id = '86000000-0000-4000-8000-000000000002'), 1, 'owner A cannot delete appointment B');
SELECT is((SELECT amount::int FROM public.expenses WHERE id = '87000000-0000-4000-8000-000000000002'), 20, 'owner A cannot alter expense B');
SELECT is((SELECT end_time::text FROM public.barber_weekly_hours WHERE id = '88000000-0000-4000-8000-000000000001'), '11:30:00', 'owner A can update their own weekly hours');
SELECT is((SELECT reason FROM public.barber_time_blocks WHERE id = '89000000-0000-4000-8000-000000000001'), 'Block A updated', 'owner A can update their own time blocks');
SELECT is((SELECT end_time::text FROM public.barber_weekly_hours WHERE id = '88000000-0000-4000-8000-000000000002'), '12:00:00', 'owner A cannot update weekly hours B');
SELECT is((SELECT count(*)::int FROM public.barber_weekly_hours WHERE id = '88000000-0000-4000-8000-000000000002'), 1, 'owner A cannot delete weekly hours B');
SELECT is((SELECT reason FROM public.barber_time_blocks WHERE id = '89000000-0000-4000-8000-000000000002'), 'Block B', 'owner A cannot update time block B');
SELECT is((SELECT count(*)::int FROM public.barber_time_blocks WHERE id = '89000000-0000-4000-8000-000000000002'), 1, 'owner A cannot delete time block B');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000001', true);
SELECT throws_ok(
  $$ INSERT INTO public.customers (barbershop_id, name) VALUES ('82000000-0000-4000-8000-000000000002', 'Injected customer') $$,
  '42501', NULL, 'owner A cannot create a customer in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.expenses (barbershop_id, description, amount) VALUES ('82000000-0000-4000-8000-000000000002', 'Injected expense', 1) $$,
  '42501', NULL, 'owner A cannot create a financial record in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.services (barbershop_id, name, duration_minutes, price) VALUES ('82000000-0000-4000-8000-000000000002', 'Injected service', 30, 1) $$,
  '42501', NULL, 'owner A cannot create a service in shop B'
);
SELECT throws_ok(
  $$ INSERT INTO public.barbers (barbershop_id, name) VALUES ('82000000-0000-4000-8000-000000000002', 'Injected barber') $$,
  '42501', NULL, 'owner A cannot create a barber in shop B'
);

-- Catalog reads are intentionally public for active shops; mutations remain
-- owner-only. This guards against incorrectly treating public booking data as private.
SELECT ok((SELECT count(*) = 1 FROM public.services WHERE id = '83000000-0000-4000-8000-000000000002'), 'active service B remains publicly readable by design');
SELECT ok((SELECT count(*) = 1 FROM public.barbers WHERE id = '84000000-0000-4000-8000-000000000002'), 'active barber B remains publicly readable by design');

-- Owner B sees only B's private data too.
SELECT set_config('request.jwt.claim.sub', '81000000-0000-4000-8000-000000000002', true);
SELECT is((SELECT count(*)::int FROM public.customers), 1, 'owner B sees only their customers');
SELECT is((SELECT count(*)::int FROM public.appointments), 1, 'owner B sees only their appointments');
SELECT is((SELECT count(*)::int FROM public.expenses), 1, 'owner B sees only their expenses');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
