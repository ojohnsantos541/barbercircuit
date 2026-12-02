-- Platform-level activation control for each barbershop.
-- Existing shops remain active by default; no tenant data is deleted.

ALTER TABLE public.barbershops
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS barbershops_is_active_idx
  ON public.barbershops (is_active);

CREATE TABLE IF NOT EXISTS public.barbershop_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barbershop_id uuid NOT NULL REFERENCES public.barbershops(id) ON DELETE RESTRICT,
  previous_is_active boolean NOT NULL,
  new_is_active boolean NOT NULL,
  reason text,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT barbershop_status_history_reason_length
    CHECK (reason IS NULL OR length(reason) <= 300)
);

CREATE INDEX IF NOT EXISTS barbershop_status_history_shop_created_idx
  ON public.barbershop_status_history (barbershop_id, created_at DESC);

ALTER TABLE public.barbershop_status_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.barbershop_status_history FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.barbershop_status_history TO service_role;

-- A narrow helper for RLS policies. The private schema is not exposed through
-- the Data API; callers can only use this boolean predicate in policy checks.
CREATE OR REPLACE FUNCTION private.is_barbershop_active(_shop uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.barbershops AS b
    WHERE b.id = _shop
      AND b.is_active = true
  );
$function$;

REVOKE ALL ON FUNCTION private.is_barbershop_active(uuid) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_barbershop_active(uuid) TO anon, authenticated;

-- Existing owner policies use this helper for every tenant-owned resource.
-- Making it status-aware closes the owner access path while preserving the
-- owner's ability to read their own barbershop row and see the suspension page.
CREATE OR REPLACE FUNCTION public.is_shop_owner(_shop uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.barbershops AS b
    WHERE b.id = _shop
      AND b.owner_user_id = (SELECT auth.uid())
      AND b.is_active = true
  );
$function$;

-- Public catalog reads must also stop when the containing shop is inactive.
DROP POLICY IF EXISTS "Anon views active barbers" ON public.barbers;
CREATE POLICY "Anon views active barbers"
  ON public.barbers
  FOR SELECT
  TO anon
  USING (active = true AND private.is_barbershop_active(barbershop_id));

DROP POLICY IF EXISTS "Authenticated reads active or owned barbers" ON public.barbers;
CREATE POLICY "Authenticated reads active or owned barbers"
  ON public.barbers
  FOR SELECT
  TO authenticated
  USING (
    (active = true AND private.is_barbershop_active(barbershop_id))
    OR public.is_shop_owner(barbershop_id)
  );

DROP POLICY IF EXISTS "Anon views active services" ON public.services;
CREATE POLICY "Anon views active services"
  ON public.services
  FOR SELECT
  TO anon
  USING (active = true AND private.is_barbershop_active(barbershop_id));

DROP POLICY IF EXISTS "Authenticated reads active or owned services" ON public.services;
CREATE POLICY "Authenticated reads active or owned services"
  ON public.services
  FOR SELECT
  TO authenticated
  USING (
    (active = true AND private.is_barbershop_active(barbershop_id))
    OR public.is_shop_owner(barbershop_id)
  );

-- Owners can edit or delete only while their shop is active. They cannot
-- change is_active themselves; only the platform-admin server action can.
DROP POLICY IF EXISTS "Owner updates barbershop" ON public.barbershops;
CREATE POLICY "Owner updates barbershop"
  ON public.barbershops
  FOR UPDATE
  TO authenticated
  USING (public.is_shop_owner(id))
  WITH CHECK ((SELECT auth.uid()) = owner_user_id AND is_active = true);

DROP POLICY IF EXISTS "Owner deletes barbershop" ON public.barbershops;
CREATE POLICY "Owner deletes barbershop"
  ON public.barbershops
  FOR DELETE
  TO authenticated
  USING (public.is_shop_owner(id));

-- Public barbershop details.
CREATE OR REPLACE FUNCTION public.get_public_barbershop_by_slug(_slug text)
RETURNS TABLE(
  id uuid,
  name text,
  slug text,
  address text,
  phone text,
  slogan text,
  logo_url text,
  public_hours_text text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT b.id, b.name, b.slug, b.address, b.phone,
         b.slogan, b.logo_url, b.public_hours_text
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true
  LIMIT 1;
$function$;

-- Public opening hours.
CREATE OR REPLACE FUNCTION public.get_public_barbershop_hours_by_slug(_slug text)
RETURNS TABLE(
  day_of_week integer,
  is_closed boolean,
  open_time text,
  close_time text,
  break_start text,
  break_end text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    h.day_of_week,
    h.is_closed,
    CASE WHEN h.open_time IS NULL THEN NULL ELSE to_char(h.open_time, 'HH24:MI') END,
    CASE WHEN h.close_time IS NULL THEN NULL ELSE to_char(h.close_time, 'HH24:MI') END,
    CASE WHEN h.break_start IS NULL THEN NULL ELSE to_char(h.break_start, 'HH24:MI') END,
    CASE WHEN h.break_end IS NULL THEN NULL ELSE to_char(h.break_end, 'HH24:MI') END
  FROM public.barbershop_weekly_hours AS h
  JOIN public.barbershops AS b ON b.id = h.barbershop_id
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true
  ORDER BY h.day_of_week;
$function$;

-- Public available slots. Preserve the current 5-minute grid, buffer, and
-- availability rules; only add the active-shop condition to the lookup.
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
  v_duration integer;
  v_now_local timestamp;
BEGIN
  IF _slug IS NULL OR length(trim(_slug)) < 2 OR length(_slug) > 120 OR _date IS NULL
     OR _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60 THEN
    RETURN;
  END IF;

  SELECT b.id INTO v_shop_id
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true;
  IF v_shop_id IS NULL THEN RETURN; END IF;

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
      SELECT 1
      FROM public.barber_time_blocks AS tb
      WHERE tb.barber_id = _barber_id
        AND tstzrange(tb.starts_at, tb.ends_at, '[)') && tstzrange(
          g.slot_start AT TIME ZONE 'America/Sao_Paulo',
          (g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo',
          '[)'
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.appointments AS a
      WHERE a.barber_id = _barber_id
        AND a.status <> 'cancelado'
        AND a.starts_at < ((g.slot_start + make_interval(mins => v_duration + 5)) AT TIME ZONE 'America/Sao_Paulo')
        AND a.ends_at + interval '5 minutes' > (g.slot_start AT TIME ZONE 'America/Sao_Paulo')
    )
  ORDER BY g.slot_start;
END;
$function$;

-- Public booking. Preserve customer deduplication, transactional availability
-- checks, 5-minute spacing, and appointment history triggers.
CREATE OR REPLACE FUNCTION public.create_public_booking(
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

  IF _date IS NULL
     OR _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60
     OR _time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     OR substring(_time from 4 for 2)::integer % 5 <> 0 THEN
    RAISE EXCEPTION 'Data ou horário inválido. Os horários começam em intervalos de 5 minutos.' USING ERRCODE = '22023';
  END IF;

  SELECT b.id INTO v_shop_id
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true;
  IF v_shop_id IS NULL THEN
    RAISE EXCEPTION 'Barbearia não encontrada ou temporariamente indisponível.' USING ERRCODE = 'P0002';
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

  v_start := v_local_start AT TIME ZONE 'America/Sao_Paulo';
  v_end := v_local_end AT TIME ZONE 'America/Sao_Paulo';
  IF v_start <= now() THEN
    RAISE EXCEPTION 'Escolha um horário futuro.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(_barber_id::text, 0));

  IF NOT public.barber_is_available_for_interval(_barber_id, v_start, v_end + interval '5 minutes') THEN
    RAISE EXCEPTION 'O atendimento e os 5 minutos de intervalo precisam caber no turno de trabalho.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.barber_time_blocks AS tb
    WHERE tb.barber_id = _barber_id
      AND tstzrange(tb.starts_at, tb.ends_at, '[)') &&
          tstzrange(v_start, v_end + interval '5 minutes', '[)')
  ) THEN
    RAISE EXCEPTION 'Este horário ou o intervalo obrigatório está bloqueado. Escolha outro.' USING ERRCODE = '23P01';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.appointments AS a
    WHERE a.barber_id = _barber_id
      AND a.status <> 'cancelado'
      AND a.starts_at < v_end + interval '5 minutes'
      AND a.ends_at + interval '5 minutes' > v_start
  ) THEN
    RAISE EXCEPTION 'É obrigatório manter 5 minutos livres entre atendimentos. Escolha outro horário.' USING ERRCODE = '23P01';
  END IF;

  SELECT c.id INTO v_customer_id
  FROM public.customers AS c
  WHERE c.barbershop_id = v_shop_id
    AND regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_phone_digits
  ORDER BY c.created_at
  LIMIT 1;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers(barbershop_id, name, phone)
    VALUES (v_shop_id, trim(_customer_name), v_phone_digits)
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET name = trim(_customer_name), phone = v_phone_digits
    WHERE id = v_customer_id
      AND barbershop_id = v_shop_id;
  END IF;

  INSERT INTO public.appointments(
    barbershop_id, customer_id, barber_id, service_id,
    starts_at, ends_at, status, price, notes
  )
  VALUES (
    v_shop_id, v_customer_id, _barber_id, _service_id,
    v_start, v_end, 'confirmado', v_price,
    'Agendamento realizado pela página pública.'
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

-- Keep public RPCs callable only by anonymous visitors as before.
REVOKE ALL ON FUNCTION public.get_public_barbershop_by_slug(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_barbershop_by_slug(text) TO anon;

REVOKE ALL ON FUNCTION public.get_public_barbershop_hours_by_slug(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_barbershop_hours_by_slug(text) TO anon;

REVOKE ALL ON FUNCTION public.get_public_booking_slots(text, uuid, uuid, date) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_booking_slots(text, uuid, uuid, date) TO anon;

REVOKE ALL ON FUNCTION public.create_public_booking(text, uuid, uuid, date, text, text, text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.create_public_booking(text, uuid, uuid, date, text, text, text) TO anon;

-- The platform admin updates the status and writes its audit event atomically.
CREATE OR REPLACE FUNCTION public.admin_set_barbershop_status(
  _shop_id uuid,
  _is_active boolean,
  _admin_user_id uuid,
  _reason text DEFAULT NULL
)
RETURNS TABLE(shop_id uuid, is_active boolean, changed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_previous boolean;
BEGIN
  IF _shop_id IS NULL OR _is_active IS NULL OR _admin_user_id IS NULL THEN
    RAISE EXCEPTION 'Parâmetros obrigatórios ausentes.' USING ERRCODE = '22023';
  END IF;

  IF _reason IS NOT NULL AND length(trim(_reason)) > 300 THEN
    RAISE EXCEPTION 'O motivo deve ter no máximo 300 caracteres.' USING ERRCODE = '22023';
  END IF;

  SELECT b.is_active
  INTO v_previous
  FROM public.barbershops AS b
  WHERE b.id = _shop_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Barbearia não encontrada.' USING ERRCODE = 'P0002';
  END IF;

  IF v_previous IS DISTINCT FROM _is_active THEN
    UPDATE public.barbershops
    SET is_active = _is_active,
        updated_at = now()
    WHERE id = _shop_id;

    INSERT INTO public.barbershop_status_history (
      barbershop_id,
      previous_is_active,
      new_is_active,
      reason,
      actor_user_id
    )
    VALUES (
      _shop_id,
      v_previous,
      _is_active,
      nullif(trim(_reason), ''),
      _admin_user_id
    );

    -- Immediately invalidate any open private barber agenda for this shop.
    PERFORM realtime.send(
      jsonb_build_object('shop_active', _is_active),
      'agenda_changed',
      'barber-agenda:' || b.agenda_token::text,
      false
    )
    FROM public.barbers AS b
    WHERE b.barbershop_id = _shop_id
      AND b.agenda_token IS NOT NULL;

    PERFORM realtime.send(
      jsonb_build_object('is_active', _is_active),
      'shop_status_changed',
      'barbershop-status:' || _shop_id::text,
      false
    );
  END IF;

  RETURN QUERY
  SELECT _shop_id, _is_active, (v_previous IS DISTINCT FROM _is_active);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_set_barbershop_status(uuid, boolean, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_barbershop_status(uuid, boolean, uuid, text) TO service_role;
