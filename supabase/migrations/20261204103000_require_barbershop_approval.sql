-- New barbershops must remain private until platform approval.
-- Existing rows are intentionally untouched: this default applies only to future inserts.

ALTER TABLE public.barbershops
  ALTER COLUMN is_active SET DEFAULT false;

DROP POLICY IF EXISTS "Owner inserts barbershop" ON public.barbershops;

CREATE POLICY "Owner inserts pending barbershop"
  ON public.barbershops
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = owner_user_id
    AND is_active = false
  );

COMMENT ON COLUMN public.barbershops.is_active IS
  'Platform-controlled activation. New barbershops are pending (false) until approved by an authorized platform administrator.';
