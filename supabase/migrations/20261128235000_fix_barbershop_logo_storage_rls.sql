-- Fix storage policy name resolution: explicitly reference storage.objects.name.
-- Without qualification, "name" resolves to barbershops.name inside the EXISTS subquery.
DROP POLICY IF EXISTS "Owners read own barbershop logos" ON storage.objects;
CREATE POLICY "Owners read own barbershop logos"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "Owners upload own barbershop logos" ON storage.objects;
CREATE POLICY "Owners upload own barbershop logos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "Owners update own barbershop logos" ON storage.objects;
CREATE POLICY "Owners update own barbershop logos"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "Owners delete own barbershop logos" ON storage.objects;
CREATE POLICY "Owners delete own barbershop logos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'barbershop-logos'
  AND EXISTS (
    SELECT 1 FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
      AND b.owner_user_id = (SELECT auth.uid())
  )
);
