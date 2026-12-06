CREATE OR REPLACE FUNCTION public.claim_billing_creation(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 UPDATE public.billing_subscriptions
 SET creation_started_at=now()
 WHERE id=p_id
   AND asaas_subscription_id IS NULL
   AND (NOT courtesy OR (courtesy_until IS NOT NULL AND courtesy_until <= now()))
   AND (creation_started_at IS NULL OR creation_started_at < now()-interval '2 minutes');
 RETURN FOUND;
END;
$$;
