-- Register a verified customer account in the public barbershop even
-- when the customer has not booked an appointment yet.
-- Existing manual records are linked only by the exact confirmed Auth email.
CREATE OR REPLACE FUNCTION public.ensure_my_customer_registration(
  _slug text,
  _customer_name text,
  _customer_phone text DEFAULT NULL
)
RETURNS TABLE(
  status text,
  customer_name text,
  customer_phone text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_email_confirmed_at timestamptz;
  v_shop_id uuid;
  v_customer_id uuid;
  v_matches integer;
  v_name text;
  v_phone_digits text;
  v_existing_name text;
  v_existing_phone text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para concluir seu cadastro.' USING ERRCODE = '42501';
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_email, v_email_confirmed_at
  FROM auth.users AS u
  WHERE u.id = v_user_id;

  IF v_email IS NULL OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Confirme seu e-mail antes de concluir o cadastro.' USING ERRCODE = '42501';
  END IF;

  v_name := coalesce(
    nullif(trim(_customer_name), ''),
    nullif(trim(split_part(v_email, '@', 1)), '')
  );
  IF v_name IS NULL OR length(v_name) < 2 OR length(v_name) > 100 THEN
    RETURN QUERY SELECT 'incomplete'::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  v_phone_digits := nullif(regexp_replace(coalesce(_customer_phone, ''), '[^0-9]', '', 'g'), '');
  IF v_phone_digits IS NOT NULL AND length(v_phone_digits) NOT BETWEEN 10 AND 13 THEN
    v_phone_digits := NULL;
  END IF;

  SELECT b.id
  INTO v_shop_id
  FROM public.barbershops AS b
  WHERE b.slug = lower(trim(_slug))
    AND b.is_active = true;

  IF v_shop_id IS NULL THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- The same per-account/shop lock is used by customer booking.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_shop_id::text || ':' || v_user_id::text, 1)
  );

  SELECT c.name, c.phone
  INTO v_existing_name, v_existing_phone
  FROM public.customers AS c
  WHERE c.barbershop_id = v_shop_id
    AND c.user_id = v_user_id
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT 'already_linked'::text, v_existing_name, v_existing_phone;
    RETURN;
  END IF;

  -- Do not use phone or name as identity. A confirmed email may link exactly
  -- one unclaimed manual profile; duplicates require human review.
  SELECT count(*)
  INTO v_matches
  FROM public.customers AS c
  WHERE c.barbershop_id = v_shop_id
    AND c.user_id IS NULL
    AND lower(trim(c.email)) = lower(trim(v_email));

  IF v_matches > 1 THEN
    RETURN QUERY SELECT 'ambiguous'::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_matches = 1 THEN
    SELECT c.id, c.name, c.phone
    INTO v_customer_id, v_existing_name, v_existing_phone
    FROM public.customers AS c
    WHERE c.barbershop_id = v_shop_id
      AND c.user_id IS NULL
      AND lower(trim(c.email)) = lower(trim(v_email))
    LIMIT 1
    FOR UPDATE;

    UPDATE public.customers AS c
    SET user_id = v_user_id,
        updated_at = now()
    WHERE c.id = v_customer_id
      AND c.barbershop_id = v_shop_id
      AND c.user_id IS NULL;

    IF FOUND THEN
      RETURN QUERY SELECT 'linked'::text, v_existing_name, v_existing_phone;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.customers (barbershop_id, user_id, name, phone, email)
  VALUES (v_shop_id, v_user_id, v_name, v_phone_digits, lower(trim(v_email)))
  RETURNING id INTO v_customer_id;

  RETURN QUERY SELECT 'created'::text, v_name, v_phone_digits;
END;
$function$;

REVOKE ALL ON FUNCTION public.ensure_my_customer_registration(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_my_customer_registration(text, text, text) TO authenticated;
