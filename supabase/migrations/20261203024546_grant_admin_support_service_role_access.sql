-- Restore the server-only privileges used by the platform support console.
-- Browser roles remain limited to requester-facing column grants and RLS policies.
-- Remove broad insert rights first; admin replies may set only the fields below.

GRANT SELECT, UPDATE ON TABLE public.support_tickets TO service_role;
GRANT SELECT, UPDATE ON TABLE public.support_messages TO service_role;
REVOKE INSERT ON TABLE public.support_tickets FROM service_role;
REVOKE INSERT ON TABLE public.support_messages FROM service_role;
GRANT INSERT (ticket_id, sender_user_id, sender_type, body)
  ON TABLE public.support_messages TO service_role;
