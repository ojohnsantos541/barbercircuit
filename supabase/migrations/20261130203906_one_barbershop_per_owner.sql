-- Each authenticated owner can manage exactly one barbershop.
-- Existing data was checked before adding this constraint.
create unique index if not exists barbershops_one_per_owner_uidx
  on public.barbershops (owner_user_id);
