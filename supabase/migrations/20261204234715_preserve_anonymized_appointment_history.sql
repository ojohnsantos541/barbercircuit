-- Preserve appointment audit facts while detaching the deleted shop.
-- The deletion worker removes identity-bearing JSON fields before deleting the shop.
ALTER TABLE public.appointment_history
  ALTER COLUMN barbershop_id DROP NOT NULL;

ALTER TABLE public.appointment_history
  DROP CONSTRAINT IF EXISTS appointment_history_barbershop_id_fkey;

ALTER TABLE public.appointment_history
  ADD CONSTRAINT appointment_history_barbershop_id_fkey
    FOREIGN KEY (barbershop_id)
    REFERENCES public.barbershops(id)
    ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS appointment_history_detached_time_idx
  ON public.appointment_history (occurred_at DESC)
  WHERE barbershop_id IS NULL;
