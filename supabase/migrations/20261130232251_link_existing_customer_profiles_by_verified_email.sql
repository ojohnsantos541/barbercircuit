-- Link an existing barbershop customer to the authenticated global account
-- only after Supabase Auth has verified the exact email address.
CREATE OR REPLACE FUNCTION public.claim_my_customer_profile(_slug text)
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
  v_matches integer;
  v_customer_id uuid;
  v_customer_name text;
  v_customer_phone text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para vincular seu cadastro.' USING ERRCODE = '42501';
  END IF;

  SELECT u.email, u.email_confirmed_at
  INTO v_email, v_email_confirmed_at
  FROM auth.users AS u
  WHERE u.id = v_user_id;

  IF v_email IS NULL OR v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Confirme seu e-mail antes de vincular o cadastro.' USING ERRCODE = '42501';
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

  -- Serialize claims for this account and shop to prevent concurrent linking.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_shop_id::text || ':' || v_user_id::text, 1)
  );

  SELECT c.name, c.phone
  INTO v_customer_name, v_customer_phone
  FROM public.customers AS c
  WHERE c.barbershop_id = v_shop_id
    AND c.user_id = v_user_id
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT 'already_linked'::text, v_customer_name, v_customer_phone;
    RETURN;
  END IF;

  -- Email is matched only after Auth verification. Never claim by name or phone.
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
    INTO v_customer_id, v_customer_name, v_customer_phone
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
      RETURN QUERY SELECT 'linked'::text, v_customer_name, v_customer_phone;
      RETURN;
    END IF;
  END IF;

  RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::text;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_my_customer_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_my_customer_profile(text) TO authenticated;
