-- Keep payments from retired hosted checkouts in an audit-only table.
-- These rows must never affect subscription access or paid_until.
CREATE TABLE IF NOT EXISTS public.billing_payment_link_payment_history (
  asaas_payment_id text PRIMARY KEY,
  asaas_payment_link_id text NOT NULL,
  subscription_id uuid REFERENCES public.billing_subscriptions(id) ON DELETE SET NULL,
  environment text NOT NULL,
  asaas_subscription_id text NOT NULL,
  status text NOT NULL,
  value_cents integer NOT NULL CHECK (value_cents >= 0),
  due_date date NOT NULL,
  invoice_url text,
  last_event_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_payment_link_payment_history_subscription_idx
  ON public.billing_payment_link_payment_history (subscription_id, created_at DESC);

ALTER TABLE public.billing_payment_link_payment_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_payment_link_payment_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.billing_payment_link_payment_history TO service_role;
