-- Move private barber agenda bearer tokens out of the exposed public schema.
-- Existing tokens are intentionally rotated because they may have been readable
-- through the public Data API before this migration.

CREATE TABLE IF NOT EXISTS private.barber_agenda_links (
  barber_id uuid PRIMARY KEY REFERENCES public.barbers(id) ON DELETE CASCADE,
  token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.barber_agenda_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.barber_agenda_links FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE private.barber_agenda_links TO service_role;

-- Create new tokens for every existing barber; never carry forward potentially
-- exposed bearer tokens.
INSERT INTO private.barber_agenda_links (barber_id, token)
SELECT b.id, gen_random_uuid()
FROM public.barbers AS b
ON CONFLICT (barber_id) DO UPDATE
SET token = EXCLUDED.token,
    created_at = now();

DROP INDEX IF EXISTS public.barbers_agenda_token_uidx;
ALTER TABLE public.barbers DROP COLUMN IF EXISTS agenda_token;

-- Appointment changes continue to broadcast to the same per-barber channel,
-- but the channel token now comes only from the private table.
CREATE OR REPLACE FUNCTION private.broadcast_barber_agenda_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  barber_key uuid;
  previous_barber_key uuid;
  token_key uuid;
BEGIN
  IF tg_op = 'UPDATE' AND old.barber_id IS DISTINCT FROM new.barber_id THEN
    previous_barber_key := old.barber_id;
    IF previous_barber_key IS NOT NULL THEN
      SELECT l.token INTO token_key
      FROM private.barber_agenda_links AS l
      WHERE l.barber_id = previous_barber_key;
      IF token_key IS NOT NULL THEN
        PERFORM realtime.send(
          jsonb_build_object('refresh', true),
          'agenda_changed',
          'barber-agenda:' || token_key::text,
          false
        );
      END IF;
    END IF;
  END IF;

  barber_key := CASE WHEN tg_op = 'DELETE' THEN old.barber_id ELSE new.barber_id END;
  IF barber_key IS NOT NULL THEN
    SELECT l.token INTO token_key
    FROM private.barber_agenda_links AS l
    WHERE l.barber_id = barber_key;
    IF token_key IS NOT NULL THEN
      PERFORM realtime.send(
        jsonb_build_object('refresh', true),
        'agenda_changed',
        'barber-agenda:' || token_key::text,
        false
      );
    END IF;
  END IF;

  IF tg_op = 'DELETE' THEN RETURN old; END IF;
  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION private.broadcast_barber_agenda_change() FROM PUBLIC, anon, authenticated;

-- Keep platform activation changes notifying open agenda pages without
-- referencing a token in public.barbers.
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

    PERFORM realtime.send(
      jsonb_build_object('shop_active', _is_active),
      'agenda_changed',
      'barber-agenda:' || l.token::text,
      false
    )
    FROM public.barbers AS b
    JOIN private.barber_agenda_links AS l ON l.barber_id = b.id
    WHERE b.barbershop_id = _shop_id;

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


-- Expose only narrow, service-role-only RPCs to trusted server functions.
-- The private table itself remains outside the Data API exposed schemas.
CREATE OR REPLACE FUNCTION public.admin_get_barber_agenda_links(_barber_ids uuid[])
RETURNS TABLE(barber_id uuid, token uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT l.barber_id, l.token
  FROM private.barber_agenda_links AS l
  WHERE l.barber_id = ANY(_barber_ids);
$function$;

CREATE OR REPLACE FUNCTION public.admin_create_barber_agenda_link(_barber_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_token uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.barbers WHERE id = _barber_id) THEN
    RAISE EXCEPTION 'Barbeiro não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO private.barber_agenda_links (barber_id)
  VALUES (_barber_id)
  ON CONFLICT (barber_id) DO NOTHING;

  SELECT l.token INTO v_token
  FROM private.barber_agenda_links AS l
  WHERE l.barber_id = _barber_id;

  RETURN v_token;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_rotate_barber_agenda_link(_barber_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_token uuid;
BEGIN
  UPDATE private.barber_agenda_links
  SET token = gen_random_uuid(),
      created_at = now()
  WHERE barber_id = _barber_id
  RETURNING token INTO v_token;

  IF v_token IS NULL THEN
    RAISE EXCEPTION 'Link privado não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_token;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_find_barber_by_agenda_token(_token uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT l.barber_id
  FROM private.barber_agenda_links AS l
  WHERE l.token = _token
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.admin_get_barber_agenda_links(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_create_barber_agenda_link(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_rotate_barber_agenda_link(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_find_barber_by_agenda_token(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_barber_agenda_links(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_barber_agenda_link(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_rotate_barber_agenda_link(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_find_barber_by_agenda_token(uuid) TO service_role;
