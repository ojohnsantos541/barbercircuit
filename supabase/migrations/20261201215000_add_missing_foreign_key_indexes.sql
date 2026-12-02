-- Add indexes supporting foreign-key lookups and related row maintenance.
-- These indexes do not change application behavior or access policies.

CREATE INDEX IF NOT EXISTS idx_appointment_history_actor_user_id
  ON public.appointment_history (actor_user_id);

CREATE INDEX IF NOT EXISTS idx_barbershop_status_history_actor_user_id
  ON public.barbershop_status_history (actor_user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_appointment_id
  ON public.notifications (appointment_id);
