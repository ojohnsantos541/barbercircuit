-- Restore the server-only privileges used by the platform support console.
-- Browser roles remain limited to the requester-facing column grants and RLS policies.

GRANT SELECT, UPDATE ON TABLE public.support_tickets TO service_role;
GRANT SELECT, UPDATE ON TABLE public.support_messages TO service_role;
GRANT INSERT (ticket_id, sender_user_id, sender_type, body)
  ON TABLE public.support_messages TO service_role;
