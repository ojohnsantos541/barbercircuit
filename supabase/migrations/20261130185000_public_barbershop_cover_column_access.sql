drop function if exists public.get_public_barbershop_cover_by_slug(text);

grant select (slug, cover_image_url) on public.barbershops to anon, authenticated;

drop policy if exists "Public reads active barbershop cover" on public.barbershops;
create policy "Public reads active barbershop cover"
on public.barbershops for select to anon, authenticated
using (is_active = true);
