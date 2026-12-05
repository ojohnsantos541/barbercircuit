-- Public service photos; only each shop owner may upload or delete its files.
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS photo_url text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('service-photos', 'service-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

GRANT SELECT (photo_url) ON TABLE public.services TO anon;

DROP POLICY IF EXISTS "Owners upload own service photos" ON storage.objects;
CREATE POLICY "Owners upload own service photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'service-photos'
  AND EXISTS (
    SELECT 1
    FROM public.services AS service
    WHERE service.id::text = (storage.foldername(storage.objects.name))[2]
      AND service.barbershop_id::text = (storage.foldername(storage.objects.name))[1]
      AND public.is_shop_owner(service.barbershop_id)
  )
);

DROP POLICY IF EXISTS "Owners delete own service photos" ON storage.objects;
CREATE POLICY "Owners delete own service photos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'service-photos'
  AND EXISTS (
    SELECT 1
    FROM public.services AS service
    WHERE service.id::text = (storage.foldername(storage.objects.name))[2]
      AND service.barbershop_id::text = (storage.foldername(storage.objects.name))[1]
      AND public.is_shop_owner(service.barbershop_id)
  )
);
