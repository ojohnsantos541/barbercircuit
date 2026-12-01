-- Keep the barber's exact configured values, but apply a safe five-minute grid
-- whenever availability is evaluated: opening rounds up and closing rounds down.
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
  FROM public.barbers b
  WHERE b.id = _barber_id AND b.active = true;
  IF v_shop_id IS NULL THEN RETURN false; END IF;

  SELECT d.is_available, d.intervals INTO v_override
  FROM public.barber_daily_availability d
  WHERE d.barber_id = _barber_id AND d.available_date = v_date;

  IF FOUND THEN
    IF NOT v_override.is_available THEN RETURN false; END IF;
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
  END IF;

  SELECT count(*) INTO v_weekly_count
  FROM public.barber_weekly_hours h
  WHERE h.barber_id = _barber_id
    AND h.day_of_week = extract(dow FROM v_date)::integer;
  IF v_weekly_count = 0 THEN RETURN false; END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.barber_weekly_hours h
    WHERE h.barber_id = _barber_id
      AND h.day_of_week = extract(dow FROM v_date)::integer
      AND (
        time '00:00'
        + ceil(extract(epoch FROM h.start_time) / 300.0)::integer * interval '5 minutes'
      ) <= v_start::time
      AND (
        time '00:00'
        + floor(extract(epoch FROM h.end_time) / 300.0)::integer * interval '5 minutes'
      ) >= v_end::time
  );
END;
$$;

REVOKE ALL ON FUNCTION public.barber_is_available_for_interval(uuid,timestamptz,timestamptz)
  FROM PUBLIC, anon, authenticated;
