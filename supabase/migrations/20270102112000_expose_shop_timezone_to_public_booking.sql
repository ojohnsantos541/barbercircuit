-- Expose the barbershop's IANA timezone to its public booking page.
DROP FUNCTION IF EXISTS public.get_public_barbershop_by_slug(text);
CREATE FUNCTION public.get_public_barbershop_by_slug(_slug text)
RETURNS TABLE(
  id uuid,
  name text,
  slug text,
  address text,
  phone text,
  slogan text,
  logo_url text,
  public_hours_text text,
  timezone text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT b.id, b.name, b.slug, b.address, b.phone,
         b.slogan, b.logo_url, b.public_hours_text,
         coalesce(nullif(b.timezone, ''), 'America/Sao_Paulo')
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_public_barbershop_by_slug(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_barbershop_by_slug(text) TO anon, authenticated;
