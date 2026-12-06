# Assinaturas de testes do Asaas

A aplicação adicionará três tabelas novas: assinaturas por barbearia, pagamentos por ciclo e eventos recebidos do Asaas. Não apaga nem modifica os cadastros, agendamentos ou a ativação das barbearias existentes. Cada nova barbearia terá 14 dias de teste; as atuais receberão 14 dias a partir da implantação. O proprietário consulta somente sua assinatura e seus pagamentos; apenas o servidor pode criar ou alterar cobranças. O administrador atual mantém o controle de cortesia pelo acesso já protegido da plataforma.

As cobranças estarão limitadas ao Sandbox. Nenhuma cobrança real, publicação ou cadastro de webhook será feito nesta etapa. O webhook somente poderá ser registrado após a publicação autorizada, para evitar notificações em um endereço que ainda não existe.

## Riscos e reversão

A implantação é aditiva. A retirada das novas telas e do menu desativa esta etapa sem afetar a operação. Não remover tabelas com histórico de cobrança; preservar para auditoria. Não há bloqueio dos agendamentos ou mudança em `is_active` nesta etapa de testes.

## SQL para revisão

```sql
-- REVIEW ONLY: apply with the approved database migration tool, never from page load.
CREATE TABLE public.billing_subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 barbershop_id uuid NOT NULL UNIQUE REFERENCES public.barbershops(id) ON DELETE CASCADE,
 environment text NOT NULL DEFAULT 'sandbox' CHECK (environment = 'sandbox'),
 plan text CHECK (plan IN ('monthly','yearly')),
 status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','pending','active','cancelled','disputed')),
 trial_ends_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
 paid_until timestamptz,
 courtesy boolean NOT NULL DEFAULT false,
 courtesy_until timestamptz,
 courtesy_reason text,
 courtesy_by uuid,
 asaas_customer_id text,
 asaas_subscription_id text UNIQUE,
 creation_started_at timestamptz,
 last_checked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.billing_subscriptions TO authenticated;
GRANT ALL ON public.billing_subscriptions TO service_role;
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads billing" ON public.billing_subscriptions FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.barbershops b WHERE b.id=barbershop_id AND b.owner_user_id=(SELECT auth.uid())));
CREATE TRIGGER billing_subscriptions_updated BEFORE UPDATE ON public.billing_subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.billing_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subscription_id uuid NOT NULL REFERENCES public.billing_subscriptions(id) ON DELETE CASCADE,
 asaas_payment_id text NOT NULL UNIQUE,
 value_cents integer NOT NULL CHECK(value_cents >= 0),
 due_date date NOT NULL,
 status text NOT NULL,
 invoice_url text,
 coverage_until timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.billing_payments TO authenticated;
GRANT ALL ON public.billing_payments TO service_role;
ALTER TABLE public.billing_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads payments" ON public.billing_payments FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.billing_subscriptions s JOIN public.barbershops b ON b.id=s.barbershop_id WHERE s.id=subscription_id AND b.owner_user_id=(SELECT auth.uid())));
CREATE TRIGGER billing_payments_updated BEFORE UPDATE ON public.billing_payments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.billing_events (
 event_id text PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.billing_events TO service_role;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.initialize_shop_billing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN INSERT INTO public.billing_subscriptions(barbershop_id) VALUES(NEW.id) ON CONFLICT(barbershop_id) DO NOTHING; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.initialize_shop_billing() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER initialize_shop_billing AFTER INSERT ON public.barbershops FOR EACH ROW EXECUTE FUNCTION public.initialize_shop_billing();
INSERT INTO public.billing_subscriptions(barbershop_id) SELECT id FROM public.barbershops ON CONFLICT(barbershop_id) DO NOTHING;

-- Lease serializes customer/subscription creation; stale requests reconcile externalReference before retrying.
CREATE FUNCTION public.claim_billing_creation(p_id uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 UPDATE public.billing_subscriptions SET creation_started_at=now() WHERE id=p_id AND asaas_subscription_id IS NULL AND NOT courtesy AND (creation_started_at IS NULL OR creation_started_at < now()-interval '2 minutes');
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.claim_billing_creation(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_billing_creation(uuid) TO service_role;

-- Payment, coverage and webhook id commit together. Replays and late old payments cannot double-grant access.
CREATE FUNCTION public.apply_billing_payment(p_subscription_id uuid,p_payment_id text,p_status text,p_value_cents integer,p_due_date date,p_invoice_url text,p_coverage_until timestamptz,p_event_id text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$
DECLARE v_max timestamptz;
BEGIN
 PERFORM 1 FROM public.billing_subscriptions WHERE id=p_subscription_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown subscription'; END IF;
 IF p_event_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.billing_events WHERE event_id=p_event_id) THEN RETURN false; END IF;
 INSERT INTO public.billing_payments(subscription_id,asaas_payment_id,status,value_cents,due_date,invoice_url,coverage_until)
 VALUES(p_subscription_id,p_payment_id,p_status,p_value_cents,p_due_date,p_invoice_url,p_coverage_until)
 ON CONFLICT(asaas_payment_id) DO UPDATE SET status=EXCLUDED.status,value_cents=EXCLUDED.value_cents,invoice_url=EXCLUDED.invoice_url,coverage_until=EXCLUDED.coverage_until
 WHERE billing_payments.subscription_id=EXCLUDED.subscription_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment subscription mismatch'; END IF;
 SELECT max(coverage_until) INTO v_max FROM public.billing_payments WHERE subscription_id=p_subscription_id AND status IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH','AWAITING_CHARGEBACK_REVERSAL');
 UPDATE public.billing_subscriptions SET paid_until=v_max,status=CASE WHEN status='cancelled' THEN 'cancelled' WHEN p_status IN ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE') THEN 'disputed' WHEN v_max>now() THEN 'active' ELSE 'pending' END WHERE id=p_subscription_id;
 IF p_event_id IS NOT NULL THEN INSERT INTO public.billing_events(event_id) VALUES(p_event_id) ON CONFLICT DO NOTHING; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.apply_billing_payment(uuid,text,text,integer,date,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_billing_payment(uuid,text,text,integer,date,text,timestamptz,text) TO service_role;

```
