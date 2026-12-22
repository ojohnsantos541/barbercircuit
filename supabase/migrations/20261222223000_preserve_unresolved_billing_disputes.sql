-- Keep a subscription blocked while any payment dispute remains unresolved.
-- A later successful payment must not clear an unrelated chargeback.
CREATE OR REPLACE FUNCTION public.apply_billing_payment(
 p_subscription_id uuid,p_payment_id text,p_status text,p_value_cents integer,
 p_due_date date,p_invoice_url text,p_coverage_until timestamptz,p_event_id text DEFAULT NULL
) RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
 v_max timestamptz;
 v_has_unresolved_dispute boolean;
BEGIN
 PERFORM 1 FROM public.billing_subscriptions WHERE id=p_subscription_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown subscription'; END IF;

 IF p_event_id IS NOT NULL AND EXISTS(
   SELECT 1 FROM public.billing_events WHERE event_id=p_event_id
 ) THEN
   RETURN false;
 END IF;

 INSERT INTO public.billing_payments AS bp(
   subscription_id,asaas_payment_id,status,value_cents,due_date,invoice_url,coverage_until
 )
 VALUES(
   p_subscription_id,p_payment_id,p_status,p_value_cents,p_due_date,p_invoice_url,p_coverage_until
 )
 ON CONFLICT(asaas_payment_id) DO UPDATE
 SET status=EXCLUDED.status,
     value_cents=EXCLUDED.value_cents,
     invoice_url=EXCLUDED.invoice_url,
     coverage_until=EXCLUDED.coverage_until
 WHERE bp.subscription_id=EXCLUDED.subscription_id;

 IF NOT FOUND THEN RAISE EXCEPTION 'Payment subscription mismatch'; END IF;

 SELECT max(coverage_until) INTO v_max
 FROM public.billing_payments
 WHERE subscription_id=p_subscription_id
   AND status IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH','AWAITING_CHARGEBACK_REVERSAL');

 SELECT EXISTS(
   SELECT 1
   FROM public.billing_payments
   WHERE subscription_id=p_subscription_id
     AND status IN ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE')
 ) INTO v_has_unresolved_dispute;

 UPDATE public.billing_subscriptions
 SET paid_until=v_max,
     status=CASE
       WHEN status='cancelled' THEN 'cancelled'
       WHEN v_has_unresolved_dispute THEN 'disputed'
       WHEN p_status IN ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE') THEN 'disputed'
       WHEN v_max>now() THEN 'active'
       ELSE 'pending'
     END
 WHERE id=p_subscription_id;

 IF p_event_id IS NOT NULL THEN
   INSERT INTO public.billing_events(event_id) VALUES(p_event_id)
   ON CONFLICT DO NOTHING;
 END IF;

 RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_billing_payment(uuid,text,text,integer,date,text,timestamptz,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_billing_payment(uuid,text,text,integer,date,text,timestamptz,text)
 TO service_role;
