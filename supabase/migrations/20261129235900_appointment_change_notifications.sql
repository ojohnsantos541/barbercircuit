-- Generate persistent notifications for appointment cancellations and meaningful edits.
-- Existing INSERT notifications are preserved; no historical rows are modified.

create or replace function public.create_appointment_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (
      barbershop_id, appointment_id, event_type, title, message
    ) values (
      new.barbershop_id,
      new.id,
      'appointment_created',
      'Novo agendamento',
      'Um cliente realizou um novo agendamento pela página da barbearia.'
    );
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status is distinct from 'cancelado'
      and new.status = 'cancelado' then
      insert into public.notifications (
        barbershop_id, appointment_id, event_type, title, message
      ) values (
        new.barbershop_id,
        new.id,
        'appointment_cancelled',
        'Agendamento cancelado',
        'Um agendamento foi cancelado. Confira a agenda para ver os detalhes.'
      );
    elsif old.starts_at is distinct from new.starts_at
      or old.ends_at is distinct from new.ends_at
      or old.barber_id is distinct from new.barber_id
      or old.service_id is distinct from new.service_id then
      insert into public.notifications (
        barbershop_id, appointment_id, event_type, title, message
      ) values (
        new.barbershop_id,
        new.id,
        'appointment_updated',
        'Agendamento atualizado',
        'Um agendamento teve seus dados ou horário alterados. Confira a agenda.'
      );
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists appointments_create_notification on public.appointments;
create trigger appointments_create_notification
  after insert or update of status, starts_at, ends_at, barber_id, service_id
  on public.appointments
  for each row
  execute function public.create_appointment_notification();

-- This function is trigger-only and must not be callable as an API/RPC endpoint.
revoke execute on function public.create_appointment_notification()
  from public, anon, authenticated;
