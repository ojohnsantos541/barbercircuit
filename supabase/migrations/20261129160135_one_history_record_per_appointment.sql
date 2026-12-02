-- Keep exactly one current history record for each appointment.
-- Preserve the first registration time and collapse older duplicate events.

alter table public.appointment_history
  add column if not exists created_at timestamptz;

with first_registration as (
  select barbershop_id, appointment_id, min(occurred_at) as first_created_at
  from public.appointment_history
  group by barbershop_id, appointment_id
)
update public.appointment_history h
set created_at = f.first_created_at
from first_registration f
where h.barbershop_id = f.barbershop_id
  and h.appointment_id = f.appointment_id
  and h.created_at is null;

with ranked as (
  select ctid,
         row_number() over (
           partition by barbershop_id, appointment_id
           order by occurred_at desc, id desc
         ) as position
  from public.appointment_history
)
delete from public.appointment_history h
using ranked r
where h.ctid = r.ctid
  and r.position > 1;

alter table public.appointment_history
  alter column created_at set default now(),
  alter column created_at set not null;

create unique index if not exists appointment_history_one_per_appointment_idx
  on public.appointment_history (barbershop_id, appointment_id);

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
  v_previous_values jsonb;
  v_snapshot jsonb;
begin
  if tg_op = 'DELETE' then
    v_shop_id := old.barbershop_id;
    v_appointment_id := old.id;
    v_snapshot := jsonb_build_object(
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
    v_event_type := 'deleted';
  elsif tg_op = 'INSERT' then
    v_shop_id := new.barbershop_id;
    v_appointment_id := new.id;
    v_snapshot := jsonb_build_object(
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
    v_event_type := 'created';
  else
    if (to_jsonb(new) - 'updated_at') is not distinct from (to_jsonb(old) - 'updated_at') then
      return new;
    end if;
    v_shop_id := new.barbershop_id;
    v_appointment_id := new.id;
    v_snapshot := jsonb_build_object(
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
    v_event_type := case
      when old.status is distinct from 'cancelado' and new.status = 'cancelado' then 'cancelled'
      when old.status is distinct from 'concluido' and new.status = 'concluido' then 'completed'
      else 'updated'
    end;
  end if;

  select h.new_values
    into v_previous_values
    from public.appointment_history h
    where h.barbershop_id = v_shop_id
      and h.appointment_id = v_appointment_id;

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
    old_values, new_values, created_at, occurred_at
  ) values (
    v_shop_id, v_appointment_id, v_event_type,
    v_actor_id, v_actor_type, v_actor_name,
    v_previous_values, v_snapshot, now(), now()
  )
  on conflict (barbershop_id, appointment_id) do update
  set event_type = excluded.event_type,
      actor_user_id = excluded.actor_user_id,
      actor_type = excluded.actor_type,
      actor_name = excluded.actor_name,
      old_values = excluded.old_values,
      new_values = excluded.new_values,
      occurred_at = excluded.occurred_at;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function public.capture_appointment_history()
  from public, anon, authenticated;
