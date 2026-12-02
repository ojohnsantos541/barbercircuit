-- Expose only the public weekly opening hours for a barbershop slug.
-- SECURITY DEFINER allows public display without granting direct table access.
CREATE OR REPLACE FUNCTION public.get_public_barbershop_hours_by_slug(_slug text)
RETURNS TABLE(
  day_of_week integer,
  is_closed boolean,
  open_time text,
  close_time text,
  break_start text,
  break_end text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    h.day_of_week,
    h.is_closed,
    CASE WHEN h.open_time IS NULL THEN NULL ELSE to_char(h.open_time, 'HH24:MI') END,
    CASE WHEN h.close_time IS NULL THEN NULL ELSE to_char(h.close_time, 'HH24:MI') END,
    CASE WHEN h.break_start IS NULL THEN NULL ELSE to_char(h.break_start, 'HH24:MI') END,
    CASE WHEN h.break_end IS NULL THEN NULL ELSE to_char(h.break_end, 'HH24:MI') END
  FROM public.barbershop_weekly_hours AS h
  JOIN public.barbershops AS b ON b.id = h.barbershop_id
  WHERE b.slug = lower(trim(_slug))
  ORDER BY h.day_of_week;
$function$;

REVOKE ALL ON FUNCTION public.get_public_barbershop_hours_by_slug(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_barbershop_hours_by_slug(text) TO anon;
