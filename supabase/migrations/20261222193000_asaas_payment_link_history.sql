-- Keep a durable audit mapping for retired hosted payment links.
-- This supports delayed webhooks without allowing an old checkout to overwrite a newer subscription.
CREATE TABLE IF NOT EXISTS public.billing_payment_link_history (
  asaas_payment_link_id text PRIMARY KEY,
  -- Preserve the provider's externalReference even if the local subscription is deleted.
  external_reference_id uuid NOT NULL,
  subscription_id uuid REFERENCES public.billing_subscriptions(id) ON DELETE SET NULL,
  environment text NOT NULL,
  asaas_subscription_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.billing_payment_link_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_payment_link_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.billing_payment_link_history TO service_role;
