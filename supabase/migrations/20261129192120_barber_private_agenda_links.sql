alter table public.barbers add column if not exists agenda_token uuid not null default gen_random_uuid();
create unique index if not exists barbers_agenda_token_uidx on public.barbers(agenda_token);

create or replace function private.broadcast_barber_agenda_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare barber_key uuid; previous_barber_key uuid; token_key uuid;
begin
 if tg_op = 'UPDATE' and old.barber_id is distinct from new.barber_id then
   previous_barber_key := old.barber_id;
   if previous_barber_key is not null then
     select agenda_token into token_key from public.barbers where id = previous_barber_key;
     if token_key is not null then perform realtime.send(jsonb_build_object('refresh',true),'agenda_changed','barber-agenda:'||token_key::text,false); end if;
   end if;
 end if;
 barber_key := case when tg_op = 'DELETE' then old.barber_id else new.barber_id end;
 if barber_key is not null then
   select agenda_token into token_key from public.barbers where id = barber_key;
   if token_key is not null then perform realtime.send(jsonb_build_object('refresh',true),'agenda_changed','barber-agenda:'||token_key::text,false); end if;
 end if;
 if tg_op = 'DELETE' then return old; end if;
 return new;
end; $$;
revoke all on function private.broadcast_barber_agenda_change() from public,anon,authenticated;
drop trigger if exists broadcast_barber_agenda_change on public.appointments;
create trigger broadcast_barber_agenda_change after insert or update or delete on public.appointments for each row execute function private.broadcast_barber_agenda_change();
