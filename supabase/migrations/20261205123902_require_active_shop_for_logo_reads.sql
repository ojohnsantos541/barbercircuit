-- Prevent owners of inactive barbershops from listing/reading their logo object records.
-- Keep the existing bucket, folder ownership, and authenticated-user restrictions.
ALTER POLICY "Owners read own barbershop logos" ON storage.objects
USING (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1
    FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
      AND b.is_active = true
  )
);
