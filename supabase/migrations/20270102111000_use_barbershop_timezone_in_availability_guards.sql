-- CI validation branch: exercise the full local Supabase migration/test stack.
-- The monthly availability row remains mandatory before a public slot can be offered.
-- Ensure the database availability guard and 5-minute validation use the shop timezone.
CREATE OR REPLACE FUNCTION public.barber_is_available_for_interval(
  _barber_id uuid,
  _starts_at timestamptz,
  _ends_at timestamptz
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_shop_id uuid;
  v_timezone text;
  v_date date;
  v_start timestamp;
  v_end timestamp;
  v_override record;
BEGIN
  IF _barber_id IS NULL OR _starts_at IS NULL OR _ends_at IS NULL OR _ends_at <= _starts_at THEN
    RETURN false;
  END IF;

  SELECT b.barbershop_id, coalesce(nullif(shop.timezone, ''), 'America/Sao_Paulo')
    INTO v_shop_id, v_timezone
    FROM public.barbers AS b
    JOIN public.barbershops AS shop ON shop.id = b.barbershop_id
   WHERE b.id = _barber_id AND b.active = true;
  IF v_shop_id IS NULL THEN RETURN false; END IF;

  v_start := _starts_at AT TIME ZONE v_timezone;
  v_end := _ends_at AT TIME ZONE v_timezone;
  IF v_start::date <> v_end::date THEN RETURN false; END IF;
  v_date := v_start::date;

  SELECT d.is_available, d.intervals INTO v_override
  FROM public.barber_daily_availability d
  WHERE d.barber_id = _barber_id
    AND d.barbershop_id = v_shop_id
    AND d.available_date = v_date;

  IF NOT FOUND OR NOT v_override.is_available THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_override.intervals) AS item(value)
    WHERE (
      time '00:00'
      + ceil(extract(epoch FROM (item.value->>'start_time')::time) / 300.0)::integer * interval '5 minutes'
    ) <= v_start::time
      AND (
        time '00:00'
        + floor(extract(epoch FROM (item.value->>'end_time')::time) / 300.0)::integer * interval '5 minutes'
      ) >= v_end::time
  );
END;
$$;

REVOKE ALL ON FUNCTION public.barber_is_available_for_interval(uuid,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_appointment_availability()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_changed boolean;
  v_timezone text;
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
    SELECT coalesce(nullif(timezone, ''), 'America/Sao_Paulo') INTO v_timezone
    FROM public.barbershops WHERE id = NEW.barbershop_id;
    v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
    IF extract(minute FROM NEW.starts_at AT TIME ZONE v_timezone)::integer % 5 <> 0
       OR extract(second FROM NEW.starts_at AT TIME ZONE v_timezone) <> 0 THEN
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
