-- Public customer registration regression tests.
-- Run only in the disposable Supabase stack used by CI.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT no_plan();

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES
  ('71000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'registration-owner@example.test', '', now(), '{}'::jsonb, '{"full_name":"Shop Owner"}'::jsonb),
  ('71000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'registration-new@example.test', '', now(), '{}'::jsonb, '{"full_name":"New Customer","whatsapp":"11999990000"}'::jsonb),
  ('71000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'registration-manual@example.test', '', now(), '{}'::jsonb, '{"full_name":"Manual Customer"}'::jsonb),
  ('71000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'registration-ambiguous@example.test', '', now(), '{}'::jsonb, '{"full_name":"Ambiguous Customer"}'::jsonb),
  ('71000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'registration-unconfirmed@example.test', '', NULL, '{}'::jsonb, '{"full_name":"Unconfirmed Customer"}'::jsonb);

INSERT INTO public.barbershops (id, name, slug, owner_user_id) VALUES
  ('72000000-0000-4000-8000-000000000001', 'Registration Test Shop', 'registration-test-shop', '71000000-0000-4000-8000-000000000001');

INSERT INTO public.customers (id, barbershop_id, name, phone, email) VALUES
  ('73000000-0000-4000-8000-000000000001', '72000000-0000-4000-8000-000000000001', 'Existing Manual Customer', '11911112222', 'registration-manual@example.test'),
  ('73000000-0000-4000-8000-000000000002', '72000000-0000-4000-8000-000000000001', 'Duplicate Manual A', NULL, 'registration-ambiguous@example.test'),
  ('73000000-0000-4000-8000-000000000003', '72000000-0000-4000-8000-000000000001', 'Duplicate Manual B', NULL, ' REGISTRATION-AMBIGUOUS@example.test ');

SELECT ok(
  NOT has_function_privilege('anon', 'public.ensure_my_customer_registration(text,text,text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.ensure_my_customer_registration(text,text,text)', 'EXECUTE'),
  'only authenticated users can execute customer registration'
);

SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000002', true); END $$;
SELECT is(
  (SELECT status FROM public.ensure_my_customer_registration('registration-test-shop', 'New Customer', '11999990000')),
  'created',
  'a verified account is registered without making an appointment'
);
SELECT is(
  (SELECT count(*)::int FROM public.customers WHERE barbershop_id = '72000000-0000-4000-8000-000000000001' AND user_id = '71000000-0000-4000-8000-000000000002'),
  1,
  'registration creates exactly one customer profile linked to the account'
);
SELECT is(
  (SELECT status FROM public.ensure_my_customer_registration('registration-test-shop', 'New Customer', '11999990000')),
  'already_linked',
  'repeated registration does not create a duplicate'
);

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000003', true); END $$;
SELECT is(
  (SELECT status FROM public.ensure_my_customer_registration('registration-test-shop', 'Manual Customer', '11999990000')),
  'linked',
  'a single manual profile with the same confirmed email is linked'
);
SELECT is(
  (SELECT id::text FROM public.customers WHERE id = '73000000-0000-4000-8000-000000000001' AND user_id = '71000000-0000-4000-8000-000000000003'),
  '73000000-0000-4000-8000-000000000001',
  'linking preserves the original customer record and its history references'
);

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000004', true); END $$;
SELECT is(
  (SELECT status FROM public.ensure_my_customer_registration('registration-test-shop', 'Ambiguous Customer', '11999990000')),
  'ambiguous',
  'duplicate unclaimed email matches require manual review'
);
SELECT is(
  (SELECT count(*)::int FROM public.customers WHERE barbershop_id = '72000000-0000-4000-8000-000000000001' AND user_id = '71000000-0000-4000-8000-000000000004'),
  0,
  'ambiguous matches are not linked and do not create a new profile'
);

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000005', true); END $$;
SELECT throws_ok(
  $$ SELECT * FROM public.ensure_my_customer_registration('registration-test-shop', 'Unconfirmed Customer', '11999990000') $$,
  '42501',
  NULL,
  'unconfirmed email cannot register a customer profile'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
