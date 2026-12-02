-- Automatically complete appointments 10 minutes after their scheduled end.
-- The job runs in Postgres, even when no barber is signed in.

create schema if not exists private authorization postgres;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.appointment_auto_completion_config (
  singleton boolean primary key default true check (singleton),
  enabled_at timestamptz not null default pg_catalog.now()
);
revoke all on table private.appointment_auto_completion_config from public, anon, authenticated;

insert into private.appointment_auto_completion_config (singleton)
values (true)
on conflict (singleton) do nothing;

create index if not exists appointments_auto_completion_idx
  on public.appointments (ends_at)
  where status in ('confirmado', 'em_andamento');

create or replace function private.complete_expired_appointments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_completed_count integer;
begin
  update public.appointments
  set status = 'concluido'
  where status in ('confirmado', 'em_andamento')
    and ends_at <= pg_catalog.now() - interval '10 minutes'
    and created_at >= (
      select enabled_at
      from private.appointment_auto_completion_config
      where singleton = true
    );

  get diagnostics v_completed_count = row_count;
  return v_completed_count;
end;
$$;

alter function private.complete_expired_appointments() owner to postgres;
revoke all on function private.complete_expired_appointments() from public, anon, authenticated;
grant execute on function private.complete_expired_appointments() to postgres;

-- Make automatic/manual completion explicit in the existing audit timeline.
alter table public.appointment_history
  drop constraint if exists appointment_history_event_type_check;

alter table public.appointment_history
  add constraint appointment_history_event_type_check
  check (event_type in ('created', 'updated', 'cancelled', 'deleted', 'completed'));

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
      when old.status is distinct from 'concluido'
        and new.status = 'concluido' then 'completed'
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

revoke execute on function public.capture_appointment_history()
  from public, anon, authenticated;

-- Replace only this feature's job if the migration is reapplied.
select cron.unschedule(jobid)
from cron.job
where jobname = 'barbercircuit-auto-complete-appointments';

select cron.schedule(
  'barbercircuit-auto-complete-appointments',
  '* * * * *',
  $$select private.complete_expired_appointments();$$
);
