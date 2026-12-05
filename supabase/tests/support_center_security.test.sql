-- Support-center security regression tests.
-- Run only in the disposable Supabase stack started by GitHub Actions.
-- All fixtures are synthetic and the transaction is rolled back at the end.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT no_plan();

-- Synthetic identities and tenant fixtures. The auth trigger creates profiles.
INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
) VALUES
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'support-customer-a@example.test', '', now(), '{}'::jsonb, '{"full_name":"Customer A"}'::jsonb),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'support-customer-b@example.test', '', now(), '{}'::jsonb, '{"full_name":"Customer B"}'::jsonb),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'support-owner-a@example.test', '', now(), '{}'::jsonb, '{"full_name":"Owner A"}'::jsonb),
  ('10000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'support-owner-b@example.test', '', now(), '{}'::jsonb, '{"full_name":"Owner B"}'::jsonb);

INSERT INTO public.barbershops (id, name, slug, owner_user_id) VALUES
  ('20000000-0000-4000-8000-000000000001', 'Support Shop A', 'support-shop-a-test', '10000000-0000-4000-8000-000000000003'),
  ('20000000-0000-4000-8000-000000000002', 'Support Shop B', 'support-shop-b-test', '10000000-0000-4000-8000-000000000004');

INSERT INTO public.barbers (id, barbershop_id, name) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Barber A'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Barber B');

INSERT INTO public.customers (id, barbershop_id, name, user_id) VALUES
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Customer A', '10000000-0000-4000-8000-000000000001'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Customer B', '10000000-0000-4000-8000-000000000002');

-- Seed known tickets/messages as the migration owner so SELECT isolation can
-- be tested independently from the INSERT policies.
INSERT INTO public.support_tickets (
  id, requester_user_id, requester_type, barbershop_id, customer_id,
  subject, category, description, status
) VALUES
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'customer', '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Customer A ticket', 'appointments', 'Synthetic ticket owned by customer A.', 'open'),
  ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'customer', '20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Customer B ticket', 'appointments', 'Synthetic ticket owned by customer B.', 'open'),
  ('50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'shop_owner', '20000000-0000-4000-8000-000000000001', NULL, 'Owner A ticket', 'technical_issue', 'Synthetic private owner ticket.', 'open'),
  ('50000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'shop_owner', '20000000-0000-4000-8000-000000000002', NULL, 'Owner B ticket', 'technical_issue', 'Synthetic private owner ticket.', 'open'),
  ('50000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'customer', '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Closed customer ticket', 'appointments', 'Synthetic closed ticket for reply policy.', 'closed');

INSERT INTO public.support_messages (id, ticket_id, sender_user_id, sender_type, body) VALUES
  ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'requester', 'Private message for customer A.'),
  ('60000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'requester', 'Private message for customer B.');

-- Catalog and grants checks.
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.support_tickets'::regclass), 'RLS is enabled on support_tickets');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.support_messages'::regclass), 'RLS is enabled on support_messages');
SELECT ok(has_table_privilege('authenticated', 'public.support_tickets', 'SELECT'), 'authenticated can select support_tickets');
SELECT ok(has_table_privilege('authenticated', 'public.support_messages', 'SELECT'), 'authenticated can select support_messages');
SELECT ok(
  NOT has_table_privilege('anon', 'public.support_tickets', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.support_tickets', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.support_messages', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.support_messages', 'INSERT'),
  'anon has no direct read or insert privileges on support tables'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.support_tickets', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.support_tickets', 'DELETE')
  AND NOT has_table_privilege('authenticated', 'public.support_messages', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.support_messages', 'DELETE'),
  'authenticated cannot update or delete support records directly'
);
SELECT ok(
  has_column_privilege('authenticated', 'public.support_tickets', 'requester_user_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'requester_type', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'barbershop_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'customer_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'barber_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'subject', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'category', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_tickets', 'description', 'INSERT'),
  'authenticated can insert the intended requester-controlled ticket fields'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_attribute a
    WHERE a.attrelid = 'public.support_tickets'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND has_column_privilege('authenticated', a.attrelid, a.attname, 'INSERT')
      AND a.attname NOT IN ('requester_user_id', 'requester_type', 'barbershop_id', 'customer_id', 'barber_id', 'subject', 'category', 'description')
  ),
  'authenticated cannot insert protected ticket fields'
);
SELECT ok(
  has_column_privilege('authenticated', 'public.support_messages', 'ticket_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_messages', 'sender_user_id', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_messages', 'sender_type', 'INSERT')
  AND has_column_privilege('authenticated', 'public.support_messages', 'body', 'INSERT'),
  'authenticated can insert the intended requester message fields'
);
SELECT ok(
  NOT EXISTS (
    SELECT 1 FROM pg_attribute a
    WHERE a.attrelid = 'public.support_messages'::regclass
      AND a.attnum > 0 AND NOT a.attisdropped
      AND has_column_privilege('authenticated', a.attrelid, a.attname, 'INSERT')
      AND a.attname NOT IN ('ticket_id', 'sender_user_id', 'sender_type', 'body')
  ),
  'authenticated cannot insert protected message fields'
);

SELECT ok(
  has_table_privilege('service_role', 'public.support_tickets', 'SELECT')
  AND has_table_privilege('service_role', 'public.support_tickets', 'UPDATE'),
  'service_role can list and update tickets for the platform support console'
);
SELECT ok(
  has_table_privilege('service_role', 'public.support_messages', 'SELECT')
  AND has_table_privilege('service_role', 'public.support_messages', 'UPDATE')
  AND has_column_privilege('service_role', 'public.support_messages', 'ticket_id', 'INSERT')
  AND has_column_privilege('service_role', 'public.support_messages', 'sender_user_id', 'INSERT')
  AND has_column_privilege('service_role', 'public.support_messages', 'sender_type', 'INSERT')
  AND has_column_privilege('service_role', 'public.support_messages', 'body', 'INSERT')
  AND NOT has_table_privilege('service_role', 'public.support_messages', 'INSERT')
  AND NOT has_column_privilege('service_role', 'public.support_messages', 'id', 'INSERT'),
  'service_role can create admin replies only through the intended message fields'
);
SELECT ok(
  NOT has_table_privilege('service_role', 'public.support_tickets', 'INSERT'),
  'service_role cannot create support tickets directly'
);
SELECT ok(
  has_table_privilege('service_role', 'public.support_attachments', 'SELECT')
  AND has_table_privilege('service_role', 'public.support_attachments', 'INSERT'),
  'service_role can list and register platform support attachments'
);

-- Exercise the same server-side actions used by the platform support console.
SET LOCAL ROLE service_role;
INSERT INTO public.support_messages (ticket_id, sender_user_id, sender_type, body)
VALUES (
  '50000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000003',
  'support',
  'Synthetic platform support reply.'
);
UPDATE public.support_tickets
SET status = 'waiting_user', updated_at = now()
WHERE id = '50000000-0000-4000-8000-000000000003';
RESET ROLE;

SELECT ok(
  EXISTS (
    SELECT 1 FROM public.support_messages
    WHERE ticket_id = '50000000-0000-4000-8000-000000000003'
      AND sender_type = 'support'
      AND body = 'Synthetic platform support reply.'
  )
  AND EXISTS (
    SELECT 1 FROM public.support_tickets
    WHERE id = '50000000-0000-4000-8000-000000000003'
      AND status = 'waiting_user'
  ),
  'service_role can post a platform reply and update the ticket status'
);

-- Switch to a real authenticated database role and emulate Supabase JWT claims.
SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true); END $$;
SELECT is((SELECT count(*)::int FROM public.support_tickets), 2, 'customer A sees only their two own tickets');
SELECT is((SELECT count(*)::int FROM public.support_tickets WHERE id = '50000000-0000-4000-8000-000000000002'), 0, 'customer A cannot read customer B ticket');
SELECT is((SELECT count(*)::int FROM public.support_tickets WHERE requester_type = 'shop_owner'), 0, 'customer A cannot read private shop-owner tickets');
SELECT is((SELECT count(*)::int FROM public.support_messages), 1, 'customer A sees only messages in their own tickets');
SELECT lives_ok(
  $$ INSERT INTO public.support_tickets (requester_user_id, requester_type, barbershop_id, customer_id, subject, category, description)
     VALUES ('10000000-0000-4000-8000-000000000001', 'customer', '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Customer A new request', 'appointments', 'A valid support request from customer A.') $$,
  'customer A can open a ticket linked to their own customer profile'
);
SELECT throws_ok(
  $$ INSERT INTO public.support_tickets (requester_user_id, requester_type, barbershop_id, customer_id, subject, category, description)
     VALUES ('10000000-0000-4000-8000-000000000001', 'customer', '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'Cross-shop request', 'appointments', 'Customer A attempts to attach customer B profile.') $$,
  '42501', NULL, 'customer A cannot attach another customer profile'
);
SELECT lives_ok(
  $$ INSERT INTO public.support_messages (ticket_id, sender_user_id, sender_type, body)
     VALUES ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'requester', 'A valid reply from customer A.') $$,
  'customer A can reply to their own open ticket'
);
SELECT throws_ok(
  $$ INSERT INTO public.support_messages (ticket_id, sender_user_id, sender_type, body)
     VALUES ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'requester', 'Attempted reply to customer B ticket.') $$,
  '42501', NULL, 'customer A cannot reply to customer B ticket'
);
SELECT throws_ok(
  $$ INSERT INTO public.support_messages (ticket_id, sender_user_id, sender_type, body)
     VALUES ('50000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'requester', 'Attempted reply to closed ticket.') $$,
  '42501', NULL, 'requesters cannot reply to resolved or closed tickets'
);

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true); END $$;
SELECT is((SELECT count(*)::int FROM public.support_tickets), 1, 'customer B sees only their own ticket');
SELECT is((SELECT count(*)::int FROM public.support_messages), 1, 'customer B sees only their own messages');

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true); END $$;
SELECT is((SELECT count(*)::int FROM public.support_tickets), 1, 'owner A sees only their own support tickets');
SELECT is((SELECT count(*)::int FROM public.support_tickets WHERE requester_type = 'customer'), 0, 'owner A cannot read customer private tickets');
SELECT lives_ok(
  $$ INSERT INTO public.support_tickets (requester_user_id, requester_type, barbershop_id, barber_id, subject, category, description)
     VALUES ('10000000-0000-4000-8000-000000000003', 'shop_owner', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Owner A team request', 'team_and_services', 'A valid request from the owner about their barber.') $$,
  'owner A can open a ticket for a barber in their own shop'
);
SELECT throws_ok(
  $$ INSERT INTO public.support_tickets (requester_user_id, requester_type, barbershop_id, barber_id, subject, category, description)
     VALUES ('10000000-0000-4000-8000-000000000003', 'shop_owner', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'Cross-shop barber', 'team_and_services', 'Owner A attempts to attach a barber from shop B.') $$,
  '42501', NULL, 'owner A cannot attach a barber from another shop'
);

DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true); END $$;
SELECT is((SELECT count(*)::int FROM public.support_tickets), 1, 'owner B sees only their own support tickets');

RESET ROLE;
SELECT * FROM finish();

ROLLBACK;
