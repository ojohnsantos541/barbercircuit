ALTER TABLE public.barbershops
  ADD COLUMN IF NOT EXISTS address_number text;

COMMENT ON COLUMN public.barbershops.address_number IS 'Número do endereço físico da barbearia; pode conter texto como S/N.';
