-- Restrict booking-slot discovery to signed-in customer accounts.
-- The public booking page already requires authentication before showing slots.
-- Keep the RPC implementation unchanged; only tighten who may execute it.

REVOKE EXECUTE ON FUNCTION public.get_public_booking_slots(text, uuid, uuid, date)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_public_booking_slots(text, uuid, uuid, date)
  TO authenticated;
