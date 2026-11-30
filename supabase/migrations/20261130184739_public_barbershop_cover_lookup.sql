create or replace function public.get_public_barbershop_cover_by_slug(_slug text)
returns table(cover_image_url text)
language sql
stable
security definer
set search_path = ''
as $function$
  select b.cover_image_url
  from public.barbershops as b
  where b.slug = lower(trim(_slug))
    and b.is_active = true
  limit 1;
$function$;

revoke all on function public.get_public_barbershop_cover_by_slug(text) from public, anon, authenticated;
grant execute on function public.get_public_barbershop_cover_by_slug(text) to anon, authenticated;
