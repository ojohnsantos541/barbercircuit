-- Make booking validation and slot generation use each barbershop's persisted IANA timezone.
-- Existing appointment instants are not rewritten.

CREATE OR REPLACE FUNCTION public.get_public_booking_slots(
  _slug text,
  _barber_id uuid,
  _service_id uuid,
  _date date
)
RETURNS TABLE(slot_time text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_shop_id uuid;
  v_timezone text;
  v_duration integer;
  v_now_local timestamp;
BEGIN
  IF _slug IS NULL OR length(trim(_slug)) < 2 OR length(_slug) > 120 OR _date IS NULL THEN
    RETURN;
  END IF;

  SELECT b.id, coalesce(nullif(b.timezone, ''), 'America/Sao_Paulo')
  INTO v_shop_id, v_timezone
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true;
  IF v_shop_id IS NULL THEN RETURN; END IF;

  IF _date < (now() AT TIME ZONE v_timezone)::date
     OR _date > (now() AT TIME ZONE v_timezone)::date + 60 THEN
    RETURN;
  END IF;

  SELECT s.duration_minutes INTO v_duration
  FROM public.services AS s
  WHERE s.id = _service_id
    AND s.barbershop_id = v_shop_id
    AND s.active = true;
  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480 THEN RETURN; END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.barbers AS b
    WHERE b.id = _barber_id
      AND b.barbershop_id = v_shop_id
      AND b.active = true
  ) THEN RETURN; END IF;

  v_now_local := now() AT TIME ZONE v_timezone;

  RETURN QUERY
  SELECT to_char(g.slot_start, 'HH24:MI')
  FROM generate_series(
    _date::timestamp,
    (_date + 1)::timestamp - make_interval(mins => v_duration + 5),
    interval '5 minutes'
  ) AS g(slot_start)
  WHERE g.slot_start > v_now_local
    AND public.barber_is_available_for_interval(
      _barber_id,
      g.slot_start AT TIME ZONE v_timezone,
      (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE v_timezone
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.barber_time_blocks AS tb
      WHERE tb.barber_id = _barber_id
        AND tstzrange(tb.starts_at, tb.ends_at, '[)') && tstzrange(
          g.slot_start AT TIME ZONE v_timezone,
          (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE v_timezone,
          '[)'
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.appointments AS a
      WHERE a.barber_id = _barber_id
        AND a.status <> 'cancelado'
        AND a.starts_at < ((g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE v_timezone)
        AND a.ends_at + interval '5 minutes' > (g.slot_start AT TIME ZONE v_timezone)
    )
  ORDER BY g.slot_start;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_customer_booking(
  _slug text,
  _barber_id uuid,
  _service_id uuid,
  _date date,
  _time text,
  _customer_name text,
  _customer_phone text
)
RETURNS TABLE(
  appointment_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  barber_name text,
  service_name text,
  price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_shop_id uuid;
  v_timezone text;
  v_duration integer;
  v_price numeric(10,2);
  v_service_name text;
  v_barber_name text;
  v_phone_digits text;
  v_email text;
  v_email_confirmed_at timestamptz;
  v_customer_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para confirmar o agendamento.' USING ERRCODE = '42501';
  END IF;
  IF _slug IS NULL OR length(trim(_slug)) < 2 OR length(_slug) > 120 THEN
    RAISE EXCEPTION 'Barbearia inválida.' USING ERRCODE = '22023';
  END IF;
  IF _customer_name IS NULL OR length(trim(_customer_name)) < 2 OR length(trim(_customer_name)) > 100 THEN
    RAISE EXCEPTION 'Informe seu nome (2 a 100 caracteres).' USING ERRCODE = '22023';
  END IF;

  SELECT b.id, coalesce(nullif(b.timezone, ''), 'America/Sao_Paulo') INTO v_shop_id, v_timezone
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true;
  IF v_shop_id IS NULL THEN
    RAISE EXCEPTION 'Barbearia não encontrada ou temporariamente indisponível.' USING ERRCODE = 'P0002';
  END IF;

  IF _date IS NULL
     OR _date < (now() AT TIME ZONE v_timezone)::date
     OR _date > (now() AT TIME ZONE v_timezone)::date + 60
     OR _time IS NULL
     OR _time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR substring(_time from 4 for 2) NOT IN ('00','05','10','15','20','25','30','35','40','45','50','55') THEN
    RAISE EXCEPTION 'Data ou horário inválido. Os horários começam em intervalos de 5 minutos.' USING ERRCODE = '22023';
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_email, v_email_confirmed_at
  FROM auth.users AS u
  WHERE u.id = v_user_id;

  IF v_email IS NULL OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Confirme seu e-mail antes de realizar o agendamento.' USING ERRCODE = '42501';
  END IF;

  v_phone_digits := regexp_replace(coalesce(_customer_phone, ''), '[^0-9]', '', 'g');
  IF length(v_phone_digits) < 10 OR length(v_phone_digits) > 13 THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD.' USING ERRCODE = '22023';
  END IF;

  SELECT s.duration_minutes, s.price, s.name
  INTO v_duration, v_price, v_service_name
  FROM public.services AS s
  WHERE s.id = _service_id
    AND s.barbershop_id = v_shop_id
    AND s.active = true;
  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480 THEN
    RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE = 'P0002';
  END IF;

  SELECT b.name INTO v_barber_name
  FROM public.barbers AS b
  WHERE b.id = _barber_id
    AND b.barbershop_id = v_shop_id
    AND b.active = true;
  IF v_barber_name IS NULL THEN
    RAISE EXCEPTION 'Profissional indisponível.' USING ERRCODE = 'P0002';
  END IF;

  v_local_start := _date + _time::time;
  v_local_end := v_local_start + make_interval(mins => v_duration);
  IF v_local_end::date <> _date THEN
    RAISE EXCEPTION 'O atendimento precisa terminar no mesmo dia.' USING ERRCODE = '22023';
  END IF;
  v_start := v_local_start AT TIME ZONE v_timezone;
  v_end := v_local_end AT TIME ZONE v_timezone;
  IF v_start <= now() THEN
    RAISE EXCEPTION 'Escolha um horário futuro.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_barber_id::text, 0));

  IF NOT public.barber_is_available_for_interval(_barber_id, v_start, v_end + interval '5 minutes') THEN
    RAISE EXCEPTION 'O atendimento e os 5 minutos de intervalo precisam caber no turno de trabalho.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.barber_time_blocks AS tb
    WHERE tb.barber_id = _barber_id
      AND tstzrange(tb.starts_at, tb.ends_at, '[)') &&
          tstzrange(v_start, v_end + interval '5 minutes', '[)')
  ) THEN
    RAISE EXCEPTION 'Este horário ou o intervalo obrigatório está bloqueado. Escolha outro.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointments AS a
    WHERE a.barber_id = _barber_id
      AND a.status <> 'cancelado'
      AND a.starts_at < v_end + interval '5 minutes'
      AND a.ends_at + interval '5 minutes' > v_start
  ) THEN
    RAISE EXCEPTION 'É obrigatório manter 5 minutos livres entre atendimentos. Escolha outro horário.' USING ERRCODE = '23P01';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_shop_id::text || ':' || v_user_id::text, 1)
  );

  SELECT c.id INTO v_customer_id
  FROM public.customers AS c
  WHERE c.barbershop_id = v_shop_id
    AND c.user_id = v_user_id
  FOR UPDATE;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers(barbershop_id, user_id, name, phone, email)
    VALUES (v_shop_id, v_user_id, trim(_customer_name), v_phone_digits, v_email)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET name = trim(_customer_name), phone = v_phone_digits, email = v_email
    WHERE id = v_customer_id
      AND barbershop_id = v_shop_id
      AND user_id = v_user_id;
  END IF;

  INSERT INTO public.appointments(
    barbershop_id, customer_id, barber_id, service_id,
    starts_at, ends_at, status, price, notes
  )
  VALUES (
    v_shop_id, v_customer_id, _barber_id, _service_id,
    v_start, v_end, 'confirmado', v_price,
    'Agendamento realizado pela conta do cliente.'
  )
  RETURNING id INTO appointment_id;

  starts_at := v_start;
  ends_at := v_end;
  barber_name := v_barber_name;
  service_name := v_service_name;
  price := v_price;
  RETURN NEXT;
END;
$function$;
     OR substring(_time from 4 for 2) NOT IN ('00','05','10','15','20','25','30','35','40','45','50','55') THEN
    RAISE EXCEPTION 'Data ou horário inválido. Os horários começam em intervalos de 5 minutos.' USING ERRCODE = '22023';
  END IF;

  SELECT s.duration_minutes, s.price, s.name
  INTO v_duration, v_price, v_service_name
  FROM public.services AS s
  WHERE s.id = _service_id
    AND s.barbershop_id = v_shop_id
    AND s.active = true;
  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480 THEN
    RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE = 'P0002';
  END IF;

  SELECT b.name INTO v_barber_name
  FROM public.barbers AS b
  WHERE b.id = _barber_id
    AND b.barbershop_id = v_shop_id
    AND b.active = true;
  IF v_barber_name IS NULL THEN
    RAISE EXCEPTION 'Profissional indisponível.' USING ERRCODE = 'P0002';
  END IF;

  v_local_start := _date + _time::time;
  v_local_end := v_local_start + make_interval(mins => v_duration);
  IF v_local_end::date <> _date THEN
    RAISE EXCEPTION 'O atendimento precisa terminar no mesmo dia.' USING ERRCODE = '22023';
  END IF;
  v_start := v_local_start AT TIME ZONE v_timezone;
  v_end := v_local_end AT TIME ZONE v_timezone;
  IF v_start <= now() THEN
    RAISE EXCEPTION 'Escolha um horário futuro.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_barber_id::text, 0));

  IF NOT public.barber_is_available_for_interval(_barber_id, v_start, v_end + interval '5 minutes') THEN
    RAISE EXCEPTION 'O atendimento e os 5 minutos de intervalo precisam caber no turno de trabalho.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.barber_time_blocks AS tb
    WHERE tb.barber_id = _barber_id
      AND tstzrange(tb.starts_at, tb.ends_at, '[)') &&
          tstzrange(v_start, v_end + interval '5 minutes', '[)')
  ) THEN
    RAISE EXCEPTION 'Este horário ou o intervalo obrigatório está bloqueado. Escolha outro.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointments AS a
    WHERE a.barber_id = _barber_id
      AND a.status <> 'cancelado'
      AND a.starts_at < v_end + interval '5 minutes'
      AND a.ends_at + interval '5 minutes' > v_start
  ) THEN
    RAISE EXCEPTION 'É obrigatório manter 5 minutos livres entre atendimentos. Escolha outro horário.' USING ERRCODE = '23P01';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_shop_id::text || ':' || v_user_id::text, 1)
  );

  SELECT c.id INTO v_customer_id
  FROM public.customers AS c
  WHERE c.barbershop_id = v_shop_id
    AND c.user_id = v_user_id
  FOR UPDATE;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers(barbershop_id, user_id, name, phone, email)
    VALUES (v_shop_id, v_user_id, trim(_customer_name), v_phone_digits, v_email)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET name = trim(_customer_name), phone = v_phone_digits, email = v_email
    WHERE id = v_customer_id
      AND barbershop_id = v_shop_id
      AND user_id = v_user_id;
  END IF;

  INSERT INTO public.appointments(
    barbershop_id, customer_id, barber_id, service_id,
    starts_at, ends_at, status, price, notes
  )
  VALUES (
    v_shop_id, v_customer_id, _barber_id, _service_id,
    v_start, v_end, 'confirmado', v_price,
    'Agendamento realizado pela conta do cliente.'
  )
  RETURNING id INTO appointment_id;

  starts_at := v_start;
  ends_at := v_end;
  barber_name := v_barber_name;
  service_name := v_service_name;
  price := v_price;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_customer_booking(text,uuid,uuid,date,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_booking(text,uuid,uuid,date,text,text,text) TO authenticated;
