-- Allow an authenticated customer to cancel only their own confirmed appointment,
-- provided the cancellation happens at least one hour before the scheduled start.
CREATE OR REPLACE FUNCTION public.cancel_my_customer_appointment(_appointment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_appointment_status text;
  v_starts_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para cancelar um agendamento.'
      USING ERRCODE = '42501';
  END IF;

  IF _appointment_id IS NULL THEN
    RAISE EXCEPTION 'Agendamento inválido.'
      USING ERRCODE = '22023';
  END IF;

  SELECT a.status, a.starts_at
    INTO v_appointment_status, v_starts_at
    FROM public.appointments AS a
    JOIN public.customers AS c
      ON c.id = a.customer_id
     AND c.barbershop_id = a.barbershop_id
   WHERE a.id = _appointment_id
     AND c.user_id = v_user_id
   FOR UPDATE OF a;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_appointment_status <> 'confirmado' THEN
    RAISE EXCEPTION 'Este agendamento não pode mais ser cancelado.'
      USING ERRCODE = '22023';
  END IF;

  IF v_starts_at < now() + interval '1 hour' THEN
    RAISE EXCEPTION 'O cancelamento só pode ser feito com pelo menos 1 hora de antecedência.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.appointments
     SET status = 'cancelado'
   WHERE id = _appointment_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_my_customer_appointment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_customer_appointment(uuid) TO authenticated;
