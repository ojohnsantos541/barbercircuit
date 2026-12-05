-- Barber profile photos: public display, owner-only upload and deletion.
ALTER TABLE public.barbers
  ADD COLUMN IF NOT EXISTS photo_url text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('barber-photos', 'barber-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- Anonymous visitors may read only the new public photo URL field.
GRANT SELECT (photo_url) ON TABLE public.barbers TO anon;

DROP POLICY IF EXISTS "Owners upload own barber photos" ON storage.objects;
CREATE POLICY "Owners upload own barber photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'barber-photos'
  AND EXISTS (
    SELECT 1
    FROM public.barbers AS barber
    WHERE barber.id::text = (storage.foldername(storage.objects.name))[2]
      AND barber.barbershop_id::text = (storage.foldername(storage.objects.name))[1]
      AND public.is_shop_owner(barber.barbershop_id)
  )
);

DROP POLICY IF EXISTS "Owners delete own barber photos" ON storage.objects;
CREATE POLICY "Owners delete own barber photos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'barber-photos'
  AND EXISTS (
    SELECT 1
    FROM public.barbers AS barber
    WHERE barber.id::text = (storage.foldername(storage.objects.name))[2]
      AND barber.barbershop_id::text = (storage.foldername(storage.objects.name))[1]
      AND public.is_shop_owner(barber.barbershop_id)
  )
);
