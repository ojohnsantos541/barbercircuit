-- Authenticated customer booking. A verified Supabase Auth identity is required;
-- phone numbers are contact details and are never used to claim an old customer row.

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT;

-- A customer has one shop-specific contact record per global BarberCircuit account.
CREATE UNIQUE INDEX IF NOT EXISTS customers_shop_user_unique
  ON public.customers (barbershop_id, user_id)
  WHERE user_id IS NOT NULL;

-- Keep the existing uniqueness rule among unlinked legacy/test records only.
-- Account-linked customers must not collide with an old record just because
-- they happen to use the same phone number.
DROP INDEX IF EXISTS public.customers_shop_phone_digits_unique;
CREATE UNIQUE INDEX customers_shop_phone_digits_unique
  ON public.customers (
    barbershop_id,
    (regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'))
  )
  WHERE user_id IS NULL
    AND phone IS NOT NULL
    AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') <> '';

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

  IF _date IS NULL
     OR _date < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     OR _date > (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60
     OR _time IS NULL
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

-- From this migration onward, new reservations must use a verified account.
-- The old anonymous endpoint remains defined for rollback but is no longer callable.
REVOKE ALL ON FUNCTION public.create_public_booking(text,uuid,uuid,date,text,text,text) FROM PUBLIC, anon, authenticated;


-- Customer-facing history is returned by a narrow RPC so a user who also owns
-- a shop cannot accidentally see the shop-wide owner dataset in Minha Conta.
CREATE OR REPLACE FUNCTION public.get_my_customer_appointments()
RETURNS TABLE(
  appointment_id uuid,
  barbershop_id uuid,
  barbershop_name text,
  barbershop_slug text,
  service_name text,
  barber_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  status text,
  price numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    a.id,
    a.barbershop_id,
    shop.name,
    shop.slug,
    service.name,
    barber.name,
    a.starts_at,
    a.ends_at,
    a.status,
    a.price
  FROM public.appointments AS a
  JOIN public.customers AS customer
    ON customer.id = a.customer_id
   AND customer.barbershop_id = a.barbershop_id
  JOIN public.barbershops AS shop
    ON shop.id = a.barbershop_id
  LEFT JOIN public.services AS service
    ON service.id = a.service_id
  LEFT JOIN public.barbers AS barber
    ON barber.id = a.barber_id
  WHERE customer.user_id = (SELECT auth.uid())
  ORDER BY a.starts_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.get_my_customer_appointments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_customer_appointments() TO authenticated;


-- The booking page remains public, but an already signed-in customer uses the
-- authenticated PostgREST role. Allow that role to call the same read-only RPCs.
GRANT EXECUTE ON FUNCTION public.get_public_barbershop_by_slug(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_booking_slots(text,uuid,uuid,date) TO authenticated;
