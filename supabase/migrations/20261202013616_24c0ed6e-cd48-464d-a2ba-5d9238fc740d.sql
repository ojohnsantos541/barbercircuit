ALTER POLICY "Owners upload own barbershop logos" ON storage.objects
WITH CHECK (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
      AND b.is_active = true
  )
);
ALTER POLICY "Owners update own barbershop logos" ON storage.objects
USING (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
      AND b.is_active = true
  )
)
WITH CHECK (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
      AND b.is_active = true
  )
);
ALTER POLICY "Owners delete own barbershop logos" ON storage.objects
USING (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
      AND b.is_active = true
  )
);

-- RLS continues to restrict every owner write to their own active shop.
-- Table-level grants override column revocations, so remove them first.
-- Definer booking/claim functions retain their existing trusted privileges.
REVOKE INSERT, UPDATE ON public.customers FROM authenticated;
REVOKE INSERT (user_id), UPDATE (user_id) ON public.customers FROM authenticated;
GRANT INSERT (id, barbershop_id, name, phone, email, notes, created_at, updated_at)
  ON public.customers TO authenticated;
GRANT UPDATE (id, barbershop_id, name, phone, email, notes, created_at, updated_at)
  ON public.customers TO authenticated;