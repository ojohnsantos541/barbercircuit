-- Customer self-service rescheduling. The existing appointment is updated in place,
-- so its identity/history is preserved and the existing update trigger notifies the shop.

CREATE OR REPLACE FUNCTION public.get_my_customer_reschedule_slots(
  _appointment_id uuid,
  _date date
)
RETURNS TABLE(slot_time text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_appointment record;
  v_duration integer;
  v_now_local timestamp;
BEGIN
  IF v_user_id IS NULL OR _appointment_id IS NULL OR _date IS NULL THEN
    RETURN;
  END IF;

  SELECT
    a.barbershop_id,
    a.barber_id,
    a.service_id,
    a.starts_at,
    a.status
  INTO v_appointment
  FROM public.appointments AS a
  JOIN public.customers AS c
    ON c.id = a.customer_id
   AND c.barbershop_id = a.barbershop_id
  WHERE a.id = _appointment_id
    AND c.user_id = v_user_id;

  IF NOT FOUND
     OR v_appointment.status <> 'confirmado'
     OR v_appointment.starts_at < now() + interval '1 hour'
     OR _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60 THEN
    RETURN;
  END IF;

  SELECT s.duration_minutes
    INTO v_duration
    FROM public.services AS s
   WHERE s.id = v_appointment.service_id
     AND s.barbershop_id = v_appointment.barbershop_id
     AND s.active = true;

  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480
     OR NOT EXISTS (
       SELECT 1
         FROM public.barbers AS b
        WHERE b.id = v_appointment.barber_id
          AND b.barbershop_id = v_appointment.barbershop_id
          AND b.active = true
     ) THEN
    RETURN;
  END IF;

  v_now_local := now() AT TIME ZONE 'America/Sao_Paulo';

  RETURN QUERY
  SELECT to_char(g.slot_start, 'HH24:MI')
    FROM generate_series(
      _date::timestamp,
      (_date + 1)::timestamp - make_interval(mins => v_duration + 5),
      interval '5 minutes'
    ) AS g(slot_start)
   WHERE g.slot_start > v_now_local
     AND public.barber_is_available_for_interval(
       v_appointment.barber_id,
       g.slot_start AT TIME ZONE 'America/Sao_Paulo',
       (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo'
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.barber_time_blocks AS tb
        WHERE tb.barber_id = v_appointment.barber_id
          AND tstzrange(tb.starts_at, tb.ends_at, '[)') && tstzrange(
            g.slot_start AT TIME ZONE 'America/Sao_Paulo',
            (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo',
            '[)'
          )
     )
     AND NOT EXISTS (
       SELECT 1
         FROM public.appointments AS a
        WHERE a.barber_id = v_appointment.barber_id
          AND a.id <> _appointment_id
          AND a.status <> 'cancelado'
          AND a.starts_at < ((g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo')
          AND a.ends_at + interval '5 minutes' > (g.slot_start AT TIME ZONE 'America/Sao_Paulo')
     )
   ORDER BY g.slot_start;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_customer_reschedule_slots(uuid,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_customer_reschedule_slots(uuid,date) TO authenticated;


CREATE OR REPLACE FUNCTION public.reschedule_my_customer_appointment(
  _appointment_id uuid,
  _date date,
  _time text
)
RETURNS TABLE(starts_at timestamptz, ends_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_appointment record;
  v_duration integer;
  v_local_start timestamp;
  v_local_end timestamp;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para remarcar um agendamento.' USING ERRCODE = '42501';
  END IF;

  IF _appointment_id IS NULL OR _date IS NULL
     OR _time IS NULL
     OR _time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR substring(_time from 4 for 2) NOT IN ('00','05','10','15','20','25','30','35','40','45','50','55') THEN
    RAISE EXCEPTION 'Data ou horário inválido. Escolha um horário em intervalos de 5 minutos.' USING ERRCODE = '22023';
  END IF;

  SELECT
    a.id,
    a.barbershop_id,
    a.barber_id,
    a.service_id,
    a.starts_at,
    a.status
  INTO v_appointment
  FROM public.appointments AS a
  JOIN public.customers AS c
    ON c.id = a.customer_id
   AND c.barbershop_id = a.barbershop_id
  WHERE a.id = _appointment_id
    AND c.user_id = v_user_id
  FOR UPDATE OF a;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  IF v_appointment.status <> 'confirmado' THEN
    RAISE EXCEPTION 'Somente agendamentos confirmados podem ser remarcados.' USING ERRCODE = '22023';
  END IF;

  IF v_appointment.starts_at < now() + interval '1 hour' THEN
    RAISE EXCEPTION 'A remarcação só pode ser feita com pelo menos 1 hora de antecedência.' USING ERRCODE = '22023';
  END IF;

  IF _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60 THEN
    RAISE EXCEPTION 'Escolha uma data entre hoje e os próximos 60 dias.' USING ERRCODE = '22023';
  END IF;

  SELECT s.duration_minutes
    INTO v_duration
    FROM public.services AS s
   WHERE s.id = v_appointment.service_id
     AND s.barbershop_id = v_appointment.barbershop_id
     AND s.active = true;

  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480
     OR NOT EXISTS (
       SELECT 1
         FROM public.barbers AS b
        WHERE b.id = v_appointment.barber_id
          AND b.barbershop_id = v_appointment.barbershop_id
          AND b.active = true
     ) THEN
    RAISE EXCEPTION 'O serviço ou profissional deste agendamento não está mais disponível.' USING ERRCODE = 'P0002';
  END IF;

  v_local_start := _date + _time::time;
  v_local_end := v_local_start + make_interval(mins => v_duration);

  IF v_local_end::date <> _date THEN
    RAISE EXCEPTION 'O atendimento precisa terminar no mesmo dia.' USING ERRCODE = '22023';
  END IF;

  v_start := v_local_start AT TIME ZONE 'America/Sao_Paulo';
  v_end := v_local_end AT TIME ZONE 'America/Sao_Paulo';

  IF v_start <= now() THEN
    RAISE EXCEPTION 'Escolha um horário futuro.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_appointment.barber_id::text, 0)
  );

  IF NOT public.barber_is_available_for_interval(
    v_appointment.barber_id, v_start, v_end + interval '5 minutes'
  ) THEN
    RAISE EXCEPTION 'O atendimento e os 5 minutos de intervalo precisam caber no turno de trabalho.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.barber_time_blocks AS tb
     WHERE tb.barber_id = v_appointment.barber_id
       AND tstzrange(tb.starts_at, tb.ends_at, '[)') &&
           tstzrange(v_start, v_end + interval '5 minutes', '[)')
  ) THEN
    RAISE EXCEPTION 'Este horário ou o intervalo obrigatório está bloqueado. Escolha outro.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.appointments AS a
     WHERE a.barber_id = v_appointment.barber_id
       AND a.id <> _appointment_id
       AND a.status <> 'cancelado'
       AND a.starts_at < v_end + interval '5 minutes'
       AND a.ends_at + interval '5 minutes' > v_start
  ) THEN
    RAISE EXCEPTION 'Este horário não está mais disponível. Escolha outro.' USING ERRCODE = '23P01';
  END IF;

  UPDATE public.appointments AS a
     SET starts_at = v_start,
         ends_at = v_end
   WHERE a.id = _appointment_id
     AND a.barbershop_id = v_appointment.barbershop_id
     AND a.customer_id IN (
       SELECT c.id
         FROM public.customers AS c
        WHERE c.barbershop_id = a.barbershop_id
          AND c.user_id = v_user_id
     );

  starts_at := v_start;
  ends_at := v_end;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.reschedule_my_customer_appointment(uuid,date,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reschedule_my_customer_appointment(uuid,date,text) TO authenticated;
