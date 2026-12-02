-- The notification function is invoked only by the appointments trigger.
-- It is not an RPC endpoint and must not be executable by API roles.
-- Revoking these grants does not remove or disable the existing trigger.
revoke execute on function public.create_appointment_notification()
  from public, anon, authenticated;
