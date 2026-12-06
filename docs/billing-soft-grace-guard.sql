-- REVIEWED MIGRATION: billing_soft_grace_guard
-- Blocks new appointments when the shop has no valid trial, paid coverage or courtesy.
-- Does not change barbershops.is_active and does not delete or modify existing appointments.
CREATE FUNCTION public.enforce_billing_access_for_new_appointments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE
  v_courtesy boolean;
  v_courtesy_until timestamptz;
  v_paid_until timestamptz;
  v_trial_ends_at timestamptz;
  v_status text;
BEGIN
  SELECT courtesy,courtesy_until,paid_until,trial_ends_at,status
    INTO v_courtesy,v_courtesy_until,v_paid_until,v_trial_ends_at,v_status
  FROM public.billing_subscriptions
  WHERE barbershop_id=NEW.barbershop_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BILLING_SUBSCRIPTION_MISSING' USING ERRCODE='P0001';
  END IF;

  -- A courtesy that is currently valid always grants access, even during a payment dispute.
  IF v_courtesy
     AND (v_courtesy_until IS NULL OR v_courtesy_until > now()) THEN
    RETURN NEW;
  END IF;

  IF v_status <> 'disputed'
     AND (v_paid_until > now() OR v_trial_ends_at > now()) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'BILLING_ACCESS_EXPIRED' USING ERRCODE='P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_billing_access_for_new_appointments() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER enforce_billing_access_before_appointment
BEFORE INSERT ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.enforce_billing_access_for_new_appointments();
