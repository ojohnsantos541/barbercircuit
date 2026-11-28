-- Tighten the trigger function's API privileges and cover its composite foreign key.
REVOKE ALL ON FUNCTION public.enforce_barber_daily_availability() FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS barber_daily_availability_barber_shop_fk_idx
  ON public.barber_daily_availability (barber_id, barbershop_id);
