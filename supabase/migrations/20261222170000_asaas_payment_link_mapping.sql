-- Add the provider Payment Link identifier to the local subscription record.
-- This migration is reviewed in Git only; do not apply to production without separate approval.
ALTER TABLE public.billing_subscriptions
  ADD COLUMN IF NOT EXISTS asaas_payment_link_id text;

CREATE UNIQUE INDEX IF NOT EXISTS billing_subscriptions_asaas_payment_link_id_uidx
  ON public.billing_subscriptions (asaas_payment_link_id)
  WHERE asaas_payment_link_id IS NOT NULL;
