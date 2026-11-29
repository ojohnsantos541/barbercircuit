-- Public booking pages only need a barber's public identity and shop association.
-- Do not expose private contact or audit fields to unauthenticated visitors.
revoke select on table public.barbers from anon;

grant select (id, name, specialty, barbershop_id, active)
  on table public.barbers
  to anon;
