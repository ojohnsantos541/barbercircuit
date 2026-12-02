-- Appointment audit history: append-only records for creation, edits, cancellation and deletion.
-- Existing appointments are intentionally not backfilled because prior values were not retained.

create table if not exists public.appointment_history (
  id uuid primary key default gen_random_uuid(),
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  appointment_id uuid not null,
  event_type text not null check (event_type in ('created', 'updated', 'cancelled', 'deleted')),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_type text not null check (actor_type in ('authenticated', 'public', 'system')),
  actor_name text not null,
  occurred_at timestamptz not null default now(),
  old_values jsonb,
  new_values jsonb
);

create index if not exists appointment_history_shop_time_idx
  on public.appointment_history (barbershop_id, occurred_at desc);

create index if not exists appointment_history_appointment_time_idx
  on public.appointment_history (barbershop_id, appointment_id, occurred_at desc);

alter table public.appointment_history enable row level security;

drop policy if exists "Shop owners can read appointment history"
  on public.appointment_history;
create policy "Shop owners can read appointment history"
  on public.appointment_history
  for select
  to authenticated
  using (public.is_shop_owner(barbershop_id));

revoke all on public.appointment_history from public, anon, authenticated;
grant select on public.appointment_history to authenticated;

create or replace function public.capture_appointment_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop_id uuid;
  v_appointment_id uuid;
  v_event_type text;
  v_actor_id uuid := auth.uid();
  v_actor_type text;
  v_actor_name text;
  v_old_values jsonb;
  v_new_values jsonb;
begin
  if tg_op = 'DELETE' then
    v_shop_id := old.barbershop_id;
    v_appointment_id := old.id;
    v_event_type := 'deleted';
    v_old_values := jsonb_build_object(
      'customer_id', old.customer_id,
      'customer_name', (select c.name from public.customers c where c.id = old.customer_id),
      'service_id', old.service_id,
      'service_name', (select s.name from public.services s where s.id = old.service_id),
      'barber_id', old.barber_id,
      'barber_name', (select b.name from public.barbers b where b.id = old.barber_id),
      'starts_at', old.starts_at,
      'ends_at', old.ends_at,
      'status', old.status,
      'price', old.price
    );
  elsif tg_op = 'INSERT' then
    v_shop_id := new.barbershop_id;
    v_appointment_id := new.id;
    v_event_type := 'created';
    v_new_values := jsonb_build_object(
      'customer_id', new.customer_id,
      'customer_name', (select c.name from public.customers c where c.id = new.customer_id),
      'service_id', new.service_id,
      'service_name', (select s.name from public.services s where s.id = new.service_id),
      'barber_id', new.barber_id,
      'barber_name', (select b.name from public.barbers b where b.id = new.barber_id),
      'starts_at', new.starts_at,
      'ends_at', new.ends_at,
      'status', new.status,
      'price', new.price
    );
  else
    if (to_jsonb(new) - 'updated_at') is not distinct from (to_jsonb(old) - 'updated_at') then
      return new;
    end if;

    v_shop_id := new.barbershop_id;
    v_appointment_id := new.id;
    v_event_type := case
      when old.status is distinct from 'cancelado'
        and new.status = 'cancelado' then 'cancelled'
      else 'updated'
    end;
    v_old_values := jsonb_build_object(
      'customer_id', old.customer_id,
      'customer_name', (select c.name from public.customers c where c.id = old.customer_id),
      'service_id', old.service_id,
      'service_name', (select s.name from public.services s where s.id = old.service_id),
      'barber_id', old.barber_id,
      'barber_name', (select b.name from public.barbers b where b.id = old.barber_id),
      'starts_at', old.starts_at,
      'ends_at', old.ends_at,
      'status', old.status,
      'price', old.price
    );
    v_new_values := jsonb_build_object(
      'customer_id', new.customer_id,
      'customer_name', (select c.name from public.customers c where c.id = new.customer_id),
      'service_id', new.service_id,
      'service_name', (select s.name from public.services s where s.id = new.service_id),
      'barber_id', new.barber_id,
      'barber_name', (select b.name from public.barbers b where b.id = new.barber_id),
      'starts_at', new.starts_at,
      'ends_at', new.ends_at,
      'status', new.status,
      'price', new.price
    );
  end if;

  if v_actor_id is not null then
    v_actor_type := 'authenticated';
    select nullif(trim(p.full_name), '')
      into v_actor_name
      from public.profiles p
      where p.id = v_actor_id;
    v_actor_name := coalesce(v_actor_name, 'Usuário autenticado');
  elsif coalesce(auth.role(), '') = 'anon' then
    v_actor_type := 'public';
    v_actor_name := 'Agendamento público';
  else
    v_actor_type := 'system';
    v_actor_name := 'Sistema';
  end if;

  insert into public.appointment_history (
    barbershop_id, appointment_id, event_type,
    actor_user_id, actor_type, actor_name,
    old_values, new_values
  ) values (
    v_shop_id, v_appointment_id, v_event_type,
    v_actor_id, v_actor_type, v_actor_name,
    v_old_values, v_new_values
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_capture_history on public.appointments;
create trigger appointments_capture_history
  after insert or update or delete on public.appointments
  for each row execute function public.capture_appointment_history();

-- Trigger-only function: API roles cannot invoke it as an RPC.
revoke execute on function public.capture_appointment_history()
  from public, anon, authenticated;
