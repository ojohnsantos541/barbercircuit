-- Durable, minimal inbox for Asaas webhook deliveries.
-- Keep this separate from billing_events: that table is the payment RPC idempotency ledger.
CREATE TABLE public.billing_webhook_inbox (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  payment_id text,
  subscription_id text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','processed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_webhook_inbox_target_check CHECK (
    (payment_id IS NOT NULL AND subscription_id IS NULL) OR
    (payment_id IS NULL AND subscription_id IS NOT NULL)
  )
);
CREATE INDEX billing_webhook_inbox_pending_idx
  ON public.billing_webhook_inbox(status, received_at)
  WHERE status IN ('pending','processing');
ALTER TABLE public.billing_webhook_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_webhook_inbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.billing_webhook_inbox TO service_role;
