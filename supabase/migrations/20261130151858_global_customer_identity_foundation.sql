-- Link each barbershop-specific customer record to one global Supabase Auth user.
-- Existing test/customer rows remain unlinked (user_id = NULL); no phone-based
-- account claiming or automatic legacy-record matching is performed.

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS user_id uuid
  REFERENCES auth.users(id)
  ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS customers_shop_user_unique
  ON public.customers (barbershop_id, user_id)
  WHERE user_id IS NOT NULL;

-- Phone numbers are contact details, not identity. Keep duplicate prevention for
-- unlinked walk-in/legacy rows while allowing a verified global account to have
-- its own row even if a test/legacy row already uses the same phone.
DROP INDEX IF EXISTS public.customers_shop_phone_digits_unique;

CREATE UNIQUE INDEX customers_shop_phone_digits_unlinked_unique
  ON public.customers (
    barbershop_id,
    (regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'))
  )
  WHERE user_id IS NULL
    AND phone IS NOT NULL
    AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') <> '';

CREATE INDEX IF NOT EXISTS customers_user_id_idx
  ON public.customers (user_id)
  WHERE user_id IS NOT NULL;

-- A customer can read only their own shop-specific profile. The existing owner
-- policy remains unchanged and continues to provide tenant-scoped management.
DROP POLICY IF EXISTS "Customer reads own customer profile" ON public.customers;
CREATE POLICY "Customer reads own customer profile"
  ON public.customers
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Customers can see only appointments attached to their own linked customer
-- record. Owners retain their existing shop-scoped appointment policy.
DROP POLICY IF EXISTS "Customer reads own appointments" ON public.appointments;
CREATE POLICY "Customer reads own appointments"
  ON public.appointments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.customers AS c
      WHERE c.id = appointments.customer_id
        AND c.barbershop_id = appointments.barbershop_id
        AND c.user_id = (SELECT auth.uid())
    )
  );
