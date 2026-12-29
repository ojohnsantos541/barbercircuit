-- Transition appointment statuses automatically at their scheduled boundaries.
-- The existing pg_cron job invokes this function every minute.
create or replace function private.complete_expired_appointments()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_enabled_at timestamptz;
  v_changed_count integer := 0;
  v_step_count integer := 0;
begin
  select enabled_at
    into v_enabled_at
    from private.appointment_auto_completion_config
    where singleton = true;

  if v_enabled_at is null then
    return 0;
  end if;

  -- At the scheduled start, move confirmed appointments into progress.
  update public.appointments
  set status = 'em_andamento'
  where status = 'confirmado'
    and starts_at <= v_now
    and ends_at > v_now
    and created_at >= v_enabled_at;

  get diagnostics v_step_count = row_count;
  v_changed_count := v_changed_count + v_step_count;

  -- At the scheduled end, complete appointments automatically.
  -- Cancelled appointments are intentionally excluded.
  update public.appointments
  set status = 'concluido'
  where status in ('confirmado', 'em_andamento')
    and ends_at <= v_now
    and created_at >= v_enabled_at;

  get diagnostics v_step_count = row_count;
  v_changed_count := v_changed_count + v_step_count;

  return v_changed_count;
end;
$$;

alter function private.complete_expired_appointments() owner to postgres;
revoke all on function private.complete_expired_appointments() from public, anon, authenticated;
grant execute on function private.complete_expired_appointments() to postgres;
