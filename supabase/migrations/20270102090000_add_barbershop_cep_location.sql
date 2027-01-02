ALTER TABLE public.barbershops
  ADD COLUMN IF NOT EXISTS cep text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS state text;

COMMENT ON COLUMN public.barbershops.cep IS 'Brazilian postal code used to resolve the barbershop location.';
COMMENT ON COLUMN public.barbershops.city IS 'City returned by the CEP provider.';
COMMENT ON COLUMN public.barbershops.state IS 'Federative unit returned by the CEP provider.';
