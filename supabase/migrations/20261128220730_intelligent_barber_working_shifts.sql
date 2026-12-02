-- Intelligent working shifts and a mandatory five-minute interval between appointments.
-- Existing weekly shifts, daily overrides, blocks, and appointments are preserved.

CREATE OR REPLACE FUNCTION public.barber_is_available_for_interval(
  _barber_id uuid, _starts_at timestamptz, _ends_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_shop_id uuid;
  v_date date;
  v_start timestamp;
  v_end timestamp;
  v_override record;
  v_weekly_count integer;
BEGIN
  IF _barber_id IS NULL OR _starts_at IS NULL OR _ends_at IS NULL OR _ends_at <= _starts_at THEN
    RETURN false;
  END IF;
  v_start := _starts_at AT TIME ZONE 'America/Sao_Paulo';
  v_end := _ends_at AT TIME ZONE 'America/Sao_Paulo';
  IF v_start::date <> v_end::date THEN RETURN false; END IF;
  v_date := v_start::date;
  SELECT b.barbershop_id INTO v_shop_id
  FROM public.barbers b WHERE b.id = _barber_id AND b.active = true;
  IF v_shop_id IS NULL THEN RETURN false; END IF;

  SELECT d.is_available, d.intervals INTO v_override
  FROM public.barber_daily_availability d
  WHERE d.barber_id = _barber_id AND d.available_date = v_date;
  IF FOUND THEN
    IF NOT v_override.is_available THEN RETURN false; END IF;
    RETURN EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_override.intervals) AS item(value)
      WHERE (item.value->>'start_time')::time <= v_start::time
        AND (item.value->>'end_time')::time >= v_end::time
    );
  END IF;

  SELECT count(*) INTO v_weekly_count
  FROM public.barber_weekly_hours h
  WHERE h.barber_id = _barber_id AND h.day_of_week = extract(dow FROM v_date)::integer;
  IF v_weekly_count = 0 THEN RETURN false; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.barber_weekly_hours h
    WHERE h.barber_id = _barber_id
      AND h.day_of_week = extract(dow FROM v_date)::integer
      AND h.start_time <= v_start::time AND h.end_time >= v_end::time
  );
END;
$$;
REVOKE ALL ON FUNCTION public.barber_is_available_for_interval(uuid,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_barber_daily_availability()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_changed := true;
  ELSE
    v_changed := NEW.barber_id IS DISTINCT FROM OLD.barber_id
      OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
      OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
      OR (OLD.status = 'cancelado' AND NEW.status <> 'cancelado');
  END IF;

  IF NEW.barber_id IS NOT NULL AND NEW.status <> 'cancelado' AND v_changed THEN
    IF NOT public.barber_is_available_for_interval(
      NEW.barber_id, NEW.starts_at, NEW.ends_at + interval '5 minutes'
    ) THEN
      RAISE EXCEPTION 'O atendimento e o intervalo obrigatório de 5 minutos precisam caber no turno de trabalho.'
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Replace the legacy weekly-only trigger logic. The daily-availability trigger above
-- validates the work shift; this trigger validates blocks and the gap to adjacent bookings.
CREATE OR REPLACE FUNCTION public.enforce_appointment_availability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_changed boolean;
BEGIN
  IF NEW.barber_id IS NULL OR NEW.status = 'cancelado' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_changed := true;
  ELSE
    v_changed := NEW.barber_id IS DISTINCT FROM OLD.barber_id
      OR NEW.starts_at IS DISTINCT FROM OLD.starts_at
      OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
      OR (OLD.status = 'cancelado' AND NEW.status <> 'cancelado');
  END IF;

  IF v_changed THEN
    IF extract(minute FROM NEW.starts_at AT TIME ZONE 'America/Sao_Paulo')::integer % 5 <> 0
       OR extract(second FROM NEW.starts_at AT TIME ZONE 'America/Sao_Paulo') <> 0 THEN
      RAISE EXCEPTION 'Os atendimentos devem começar em intervalos de 5 minutos.'
        USING ERRCODE = '22023';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.barber_id::text, 0));

    IF EXISTS (
      SELECT 1 FROM public.barber_time_blocks b
      WHERE b.barber_id = NEW.barber_id
        AND tstzrange(b.starts_at, b.ends_at, '[)') &&
            tstzrange(NEW.starts_at, NEW.ends_at + interval '5 minutes', '[)')
    ) THEN
      RAISE EXCEPTION 'O barbeiro está bloqueado neste horário ou no intervalo de preparação.'
        USING ERRCODE = '23P01';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.barbershop_id = NEW.barbershop_id
        AND a.barber_id = NEW.barber_id
        AND a.status <> 'cancelado'
        AND (TG_OP = 'INSERT' OR a.id <> NEW.id)
        AND a.starts_at < NEW.ends_at + interval '5 minutes'
        AND a.ends_at + interval '5 minutes' > NEW.starts_at
    ) THEN
      RAISE EXCEPTION 'É obrigatório manter 5 minutos livres entre atendimentos deste profissional.'
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


-- Serialize one-off block creation with appointment creation and reject blocks
-- that would cover an existing appointment.
CREATE OR REPLACE FUNCTION public.enforce_barber_time_block_conflicts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.barber_id::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.barber_id = NEW.barber_id
      AND a.status <> 'cancelado'
      AND (TG_OP = 'INSERT' OR a.id <> NEW.id)
      AND tstzrange(a.starts_at, a.ends_at + interval '5 minutes', '[)') &&
          tstzrange(NEW.starts_at, NEW.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'Já existe agendamento neste intervalo. Remaneje ou cancele o atendimento antes de bloquear esse horário.'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_barber_time_block_conflicts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_appointment_availability() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_barber_daily_availability() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS barber_time_blocks_prevent_appointment_overlap ON public.barber_time_blocks;
CREATE TRIGGER barber_time_blocks_prevent_appointment_overlap
  BEFORE INSERT OR UPDATE OF barber_id, starts_at, ends_at
  ON public.barber_time_blocks
  FOR EACH ROW EXECUTE FUNCTION public.enforce_barber_time_block_conflicts();

CREATE OR REPLACE FUNCTION public.get_public_booking_slots(
  _slug text, _barber_id uuid, _service_id uuid, _date date
) RETURNS TABLE(slot_time text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_shop_id uuid;
  v_duration integer;
  v_now_local timestamp;
BEGIN
  IF _slug IS NULL OR length(trim(_slug)) < 2 OR length(_slug) > 120 OR _date IS NULL
     OR _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60 THEN
    RETURN;
  END IF;

  SELECT b.id INTO v_shop_id FROM public.barbershops b WHERE b.slug = lower(trim(_slug));
  IF v_shop_id IS NULL THEN RETURN; END IF;

  SELECT s.duration_minutes INTO v_duration FROM public.services s
  WHERE s.id = _service_id AND s.barbershop_id = v_shop_id AND s.active = true;
  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480 THEN RETURN; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.barbers b
    WHERE b.id = _barber_id AND b.barbershop_id = v_shop_id AND b.active = true
  ) THEN RETURN; END IF;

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
      _barber_id,
      g.slot_start AT TIME ZONE 'America/Sao_Paulo',
      (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.barber_time_blocks tb
      WHERE tb.barber_id = _barber_id
        AND tstzrange(tb.starts_at, tb.ends_at, '[)') && tstzrange(
          g.slot_start AT TIME ZONE 'America/Sao_Paulo',
          (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo',
          '[)'
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.barber_id = _barber_id AND a.status <> 'cancelado'
        AND a.starts_at < ((g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo')
        AND a.ends_at + interval '5 minutes' > (g.slot_start AT TIME ZONE 'America/Sao_Paulo')
    )
  ORDER BY g.slot_start;
END;
$$;
REVOKE ALL ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) TO anon;

CREATE OR REPLACE FUNCTION public.create_public_booking(
  _slug text, _barber_id uuid, _service_id uuid, _date date, _time text,
  _customer_name text, _customer_phone text
) RETURNS TABLE(
  appointment_id uuid, starts_at timestamptz, ends_at timestamptz,
  barber_name text, service_name text, price numeric
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_shop_id uuid;
  v_duration integer;
  v_price numeric(10,2);
  v_service_name text;
  v_barber_name text;
  v_phone_digits text;
  v_customer_id uuid;
  v_start timestamptz;
  v_end timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
BEGIN
  IF _slug IS NULL OR length(trim(_slug)) < 2 OR length(_slug) > 120 THEN
    RAISE EXCEPTION 'Barbearia inválida.' USING ERRCODE = '22023';
  END IF;
  IF _customer_name IS NULL OR length(trim(_customer_name)) < 2 OR length(trim(_customer_name)) > 100 THEN
    RAISE EXCEPTION 'Informe seu nome (2 a 100 caracteres).' USING ERRCODE = '22023';
  END IF;
  v_phone_digits := regexp_replace(coalesce(_customer_phone, ''), '[^0-9]', '', 'g');
  IF length(v_phone_digits) < 10 OR length(v_phone_digits) > 13 THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD.' USING ERRCODE = '22023';
  END IF;
  IF _date IS NULL OR _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60
     OR _time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR substring(_time from 4 for 2)::integer % 5 <> 0 THEN
    RAISE EXCEPTION 'Data ou horário inválido. Os horários começam em intervalos de 5 minutos.' USING ERRCODE = '22023';
  END IF;

  SELECT b.id INTO v_shop_id FROM public.barbershops b WHERE b.slug = lower(trim(_slug));
  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'Barbearia não encontrada.' USING ERRCODE = 'P0002'; END IF;

  SELECT s.duration_minutes, s.price, s.name INTO v_duration, v_price, v_service_name
  FROM public.services s
  WHERE s.id = _service_id AND s.barbershop_id = v_shop_id AND s.active = true;
  IF v_duration IS NULL OR v_duration < 5 OR v_duration > 480 THEN
    RAISE EXCEPTION 'Serviço indisponível.' USING ERRCODE = 'P0002';
  END IF;

  SELECT b.name INTO v_barber_name FROM public.barbers b
  WHERE b.id = _barber_id AND b.barbershop_id = v_shop_id AND b.active = true;
  IF v_barber_name IS NULL THEN RAISE EXCEPTION 'Profissional indisponível.' USING ERRCODE = 'P0002'; END IF;

  v_local_start := _date + _time::time;
  v_local_end := v_local_start + make_interval(mins => v_duration);
  IF v_local_end::date <> _date THEN
    RAISE EXCEPTION 'O atendimento precisa terminar no mesmo dia.' USING ERRCODE = '22023';
  END IF;
  v_start := v_local_start AT TIME ZONE 'America/Sao_Paulo';
  v_end := v_local_end AT TIME ZONE 'America/Sao_Paulo';
  IF v_start <= now() THEN RAISE EXCEPTION 'Escolha um horário futuro.' USING ERRCODE = '22023'; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_barber_id::text, 0));

  IF NOT public.barber_is_available_for_interval(_barber_id, v_start, v_end + interval '5 minutes') THEN
    RAISE EXCEPTION 'O atendimento e os 5 minutos de intervalo precisam caber no turno de trabalho.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.barber_time_blocks tb
    WHERE tb.barber_id = _barber_id
      AND tstzrange(tb.starts_at, tb.ends_at, '[)') &&
          tstzrange(v_start, v_end + interval '5 minutes', '[)')
  ) THEN
    RAISE EXCEPTION 'Este horário ou o intervalo obrigatório está bloqueado. Escolha outro.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.barber_id = _barber_id AND a.status <> 'cancelado'
      AND a.starts_at < v_end + interval '5 minutes'
      AND a.ends_at + interval '5 minutes' > v_start
  ) THEN
    RAISE EXCEPTION 'É obrigatório manter 5 minutos livres entre atendimentos. Escolha outro horário.' USING ERRCODE = '23P01';
  END IF;

  SELECT c.id INTO v_customer_id FROM public.customers c
  WHERE c.barbershop_id = v_shop_id
    AND regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_phone_digits
  ORDER BY c.created_at LIMIT 1;
  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers(barbershop_id, name, phone)
    VALUES (v_shop_id, trim(_customer_name), v_phone_digits)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers SET name = trim(_customer_name), phone = v_phone_digits
    WHERE id = v_customer_id AND barbershop_id = v_shop_id;
  END IF;

  INSERT INTO public.appointments(
    barbershop_id, customer_id, barber_id, service_id, starts_at, ends_at, status, price, notes
  ) VALUES (
    v_shop_id, v_customer_id, _barber_id, _service_id, v_start, v_end,
    'confirmado', v_price, 'Agendamento realizado pela página pública.'
  ) RETURNING id INTO appointment_id;

  starts_at := v_start;
  ends_at := v_end;
  barber_name := v_barber_name;
  service_name := v_service_name;
  price := v_price;
  RETURN NEXT;
END;
$$;
