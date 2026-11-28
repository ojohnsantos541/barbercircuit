-- Per-date availability overrides for the monthly barber calendar.
CREATE TABLE IF NOT EXISTS public.barber_daily_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barbershop_id uuid NOT NULL REFERENCES public.barbershops(id) ON DELETE CASCADE,
  barber_id uuid NOT NULL,
  available_date date NOT NULL,
  is_available boolean NOT NULL DEFAULT true,
  intervals jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT barber_daily_availability_barber_same_shop_fk
    FOREIGN KEY (barber_id, barbershop_id) REFERENCES public.barbers(id, barbershop_id) ON DELETE CASCADE,
  CONSTRAINT barber_daily_availability_unique UNIQUE (barber_id, available_date),
  CONSTRAINT barber_daily_availability_intervals_array CHECK (jsonb_typeof(intervals) = 'array')
);
CREATE INDEX IF NOT EXISTS barber_daily_availability_shop_date_idx
  ON public.barber_daily_availability (barbershop_id, available_date);
ALTER TABLE public.barber_daily_availability ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners manage daily barber availability"
  ON public.barber_daily_availability FOR ALL TO authenticated
  USING (public.is_shop_owner(barbershop_id))
  WITH CHECK (public.is_shop_owner(barbershop_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.barber_daily_availability TO authenticated;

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
  SELECT b.barbershop_id INTO v_shop_id FROM public.barbers b WHERE b.id = _barber_id AND b.active = true;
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

  SELECT count(*) INTO v_weekly_count FROM public.barber_weekly_hours h
  WHERE h.barber_id = _barber_id AND h.day_of_week = extract(dow FROM v_date)::integer;
  IF v_weekly_count > 0 THEN
    RETURN EXISTS (
      SELECT 1 FROM public.barber_weekly_hours h
      WHERE h.barber_id = _barber_id
        AND h.day_of_week = extract(dow FROM v_date)::integer
        AND h.start_time <= v_start::time AND h.end_time >= v_end::time
    );
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.barber_is_available_for_interval(uuid,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_barber_daily_availability()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.barber_id IS NOT NULL AND NEW.status <> 'cancelado'
     AND NOT public.barber_is_available_for_interval(NEW.barber_id, NEW.starts_at, NEW.ends_at) THEN
    RAISE EXCEPTION 'Este profissional não atende neste horário. Escolha outro horário disponível.'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS appointments_enforce_daily_availability ON public.appointments;
CREATE TRIGGER appointments_enforce_daily_availability
  BEFORE INSERT OR UPDATE OF barber_id, starts_at, ends_at, status
  ON public.appointments FOR EACH ROW
  EXECUTE FUNCTION public.enforce_barber_daily_availability();

CREATE OR REPLACE FUNCTION public.get_public_booking_slots(_slug text,_barber_id uuid,_service_id uuid,_date date)
RETURNS TABLE(slot_time text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_shop_id uuid; v_duration integer; v_now_local timestamp;
BEGIN
 IF _slug IS NULL OR length(trim(_slug))<2 OR length(_slug)>120 OR _date IS NULL
    OR _date<(now() AT TIME ZONE 'America/Sao_Paulo')::date
    OR _date>(now() AT TIME ZONE 'America/Sao_Paulo')::date+60 THEN RETURN; END IF;
 SELECT b.id INTO v_shop_id FROM public.barbershops b WHERE b.slug=lower(trim(_slug));
 IF v_shop_id IS NULL THEN RETURN; END IF;
 SELECT s.duration_minutes INTO v_duration FROM public.services s
  WHERE s.id=_service_id AND s.barbershop_id=v_shop_id AND s.active=true;
 IF v_duration IS NULL OR v_duration<5 OR v_duration>480 THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.barbers b WHERE b.id=_barber_id AND b.barbershop_id=v_shop_id AND b.active=true) THEN RETURN; END IF;
 v_now_local:=now() AT TIME ZONE 'America/Sao_Paulo';
 RETURN QUERY
 SELECT to_char(g.slot_start,'HH24:MI')
 FROM generate_series(_date::timestamp,(_date+1)::timestamp-make_interval(mins=>v_duration),interval '15 minutes') AS g(slot_start)
 WHERE g.slot_start>v_now_local
 AND public.barber_is_available_for_interval(_barber_id,
      g.slot_start AT TIME ZONE 'America/Sao_Paulo',
      (g.slot_start+make_interval(mins=>v_duration)) AT TIME ZONE 'America/Sao_Paulo')
 AND NOT EXISTS(SELECT 1 FROM public.barber_time_blocks tb WHERE tb.barber_id=_barber_id
   AND tstzrange(tb.starts_at,tb.ends_at,'[)') && tstzrange(
     g.slot_start AT TIME ZONE 'America/Sao_Paulo',
     (g.slot_start+make_interval(mins=>v_duration)) AT TIME ZONE 'America/Sao_Paulo','[)'))
 AND NOT EXISTS(SELECT 1 FROM public.appointments a WHERE a.barber_id=_barber_id AND a.status<>'cancelado'
   AND tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(
     g.slot_start AT TIME ZONE 'America/Sao_Paulo',
     (g.slot_start+make_interval(mins=>v_duration)) AT TIME ZONE 'America/Sao_Paulo','[)'))
 ORDER BY g.slot_start;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) TO anon;
